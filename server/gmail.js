import crypto from "node:crypto";
import { config } from "./config.js";
import { getGmailConfig, saveGmailAuthorization } from "./settings.js";

// Gmail API over HTTPS (Render blocks outbound SMTP).
// The admin connects a dedicated Gmail account once (OAuth 2 consent); the refresh token is stored encrypted.

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const SCOPES = ["https://www.googleapis.com/auth/gmail.send", "openid", "email"];

export const redirectUri = () => `${config.baseUrl}/api/admin/email/callback`;

export class GmailError extends Error {
  constructor(code, message, detail = "") { super(message); this.code = code; this.detail = String(detail).slice(0, 300); }
}

// ---- OAuth consent (admin only) ----
const pendingStates = new Map();   // state -> { userId, expires }  (single instance, 10 min)

export async function consentUrl(userId) {
  const c = await getGmailConfig();
  if (!c?.clientId || !c.clientSecret) throw new GmailError("NOT_CONFIGURED", "Enregistrez d’abord l’ID et le secret du client OAuth.");
  const state = crypto.randomBytes(24).toString("base64url");
  const now = Date.now();
  for (const [k, v] of pendingStates) if (v.expires < now) pendingStates.delete(k);
  pendingStates.set(state, { userId, expires: now + 10 * 60_000 });
  const p = new URLSearchParams({
    client_id: c.clientId, redirect_uri: redirectUri(), response_type: "code", scope: SCOPES.join(" "),
    access_type: "offline", prompt: "consent", include_granted_scopes: "true", state,
  });
  return `${AUTH_URL}?${p}`;
}

export async function handleCallback({ code, state, error }, user) {
  const pending = pendingStates.get(state);
  pendingStates.delete(state);
  if (!pending || pending.expires < Date.now() || pending.userId !== user.id) throw new GmailError("BAD_STATE", "Demande expirée ou invalide : recommencez la connexion.");
  if (error) throw new GmailError("DENIED", "Autorisation refusée dans la fenêtre Google.", error);
  const c = await getGmailConfig();
  const tokens = await tokenRequest({
    code, client_id: c.clientId, client_secret: c.clientSecret, redirect_uri: redirectUri(), grant_type: "authorization_code",
  });
  if (!tokens.refresh_token) throw new GmailError("NO_REFRESH", "Google n’a pas fourni d’autorisation durable : révoquez l’accès YDNA sur myaccount.google.com/permissions puis reconnectez.");
  if (!String(tokens.scope || "").includes("gmail.send")) throw new GmailError("SCOPE", "L’autorisation « Envoyer des e-mails » n’a pas été accordée : cochez-la lors de la connexion.");
  const email = emailFromIdToken(tokens.id_token);
  await saveGmailAuthorization({ refreshToken: tokens.refresh_token, email }, user.email);
  cachedToken = null;
  return { email };
}

function emailFromIdToken(idToken) {
  try { return JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString("utf8")).email || ""; }
  catch { return ""; }
}

async function tokenRequest(params) {
  let r;
  try {
    r = await fetch(TOKEN_URL, { method: "POST", body: new URLSearchParams(params), signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    throw new GmailError("NETWORK", "Serveur Google injoignable.", e.message);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (data.error === "invalid_grant") throw new GmailError("INVALID_GRANT", "Autorisation Gmail expirée ou révoquée : cliquez sur « Connecter le compte Gmail ». (Si cela se reproduit tous les 7 jours, passez l’application Google en statut « En production ».)", data.error_description);
    if (data.error === "invalid_client") throw new GmailError("INVALID_CLIENT", "ID ou secret du client OAuth incorrect.", data.error_description);
    if (data.error === "redirect_uri_mismatch") throw new GmailError("REDIRECT", `URI de redirection non autorisée : ajoutez ${redirectUri()} dans le client OAuth Google.`, data.error_description);
    throw new GmailError("TOKEN", "Échange de jeton refusé par Google.", `${data.error || r.status} ${data.error_description || ""}`);
  }
  return data;
}

// ---- Access token (refreshed when needed) ----
let cachedToken = null;   // { token, expires, refreshToken }

async function accessToken(c) {
  if (cachedToken && cachedToken.refreshToken === c.refreshToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.token;
  const data = await tokenRequest({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken, grant_type: "refresh_token" });
  cachedToken = { token: data.access_token, expires: Date.now() + (data.expires_in || 3600) * 1000, refreshToken: c.refreshToken };
  return cachedToken.token;
}

/** Send a raw RFC 822 message (Buffer). The "From" address is the connected Gmail account. */
export async function gmailSendRaw(raw) {
  const c = await getGmailConfig();
  if (!c?.refreshToken) throw new GmailError("NOT_CONNECTED", "Envoi d’e-mails non configuré : Administration → E-mail.");
  const token = await accessToken(c);
  let r;
  try {
    r = await fetch(SEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: raw.toString("base64url") }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw new GmailError("NETWORK", "API Gmail injoignable.", e.message);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = data.error?.message || "";
    if (r.status === 401) { cachedToken = null; throw new GmailError("AUTH", "Jeton Gmail refusé : reconnectez le compte Gmail.", msg); }
    if (r.status === 403 && /has not been used|disabled/i.test(msg)) throw new GmailError("API_DISABLED", "L’API Gmail n’est pas activée dans le projet Google Cloud.", msg);
    if (r.status === 403 || r.status === 429) throw new GmailError("QUOTA", "Envoi refusé par Gmail (quota ou droits).", msg);
    throw new GmailError("SEND", "Échec de l’envoi par l’API Gmail.", `${r.status} ${msg}`);
  }
  return { id: data.id, from: c.email };
}
