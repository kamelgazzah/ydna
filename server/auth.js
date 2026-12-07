import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { getMigrations } from "better-auth/db/migration";
import { pool } from "./db.js";
import { config, googleEnabled, isAllowed, isAdminEmail } from "./config.js";
import { sendMail, describeMailError } from "./mailer.js";
import { invitationEmail, resetEmail } from "./emails.js";

export const ROLES = ["admin", "dataadmin", "user"];   // dataadmin: scope to be defined

// Accounts being created by an admin (bypass the sign-up allow-list): email -> { role, invitedBy }
export const pendingInvites = new Map();
// Accounts being created by the public sign-up form (V0.6.0): email -> true. They start "pending" (no sign-in
// until an admin approves the request, see signup.js)
export const pendingSignups = new Set();
// Last password-link delivery per e-mail, read by the admin "users" routes: email -> { url, sent, error, at }
export const deliveries = new Map();

const options = {
  database: pool,
  secret: config.authSecret,
  baseURL: config.baseUrl,
  trustedOrigins: [config.baseUrl],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    resetPasswordTokenExpiresIn: 24 * 3600,      // invitation / reset link: 24 h, single use
    revokeSessionsOnPasswordReset: true,
    // One mechanism for both "set my password" (invitation: never had a password) and "forgot my password"
    sendResetPassword: async ({ user, url }) => {
      const email = String(user.email).toLowerCase();
      if (user.disabled) { deliveries.set(email, { url: null, sent: false, error: "Compte désactivé", at: Date.now() }); return; }
      const invite = !(await hasPassword(user.id));
      const invitedBy = pendingInvites.get(email)?.invitedBy;
      const mail = invite ? invitationEmail({ name: user.name, url, invitedBy }) : resetEmail({ name: user.name, url });
      try {
        await sendMail({ to: user.email, ...mail });
        deliveries.set(email, { url, sent: true, error: null, kind: invite ? "invitation" : "reset", at: Date.now() });
      } catch (e) {
        // Never break the flow: the admin sees the error and can copy the link manually
        deliveries.set(email, { url, sent: false, error: describeMailError(e).message, kind: invite ? "invitation" : "reset", at: Date.now() });
        console.error(`E-mail not sent to ${email}: ${describeMailError(e).code}`);
      }
    },
    // Setting a password through the e-mailed link proves the address
    onPasswordReset: async ({ user }) => {
      await pool.query(`UPDATE "user" SET "emailVerified" = true, "updatedAt" = now() WHERE id = $1`, [user.id]);
    },
  },
  socialProviders: googleEnabled()
    ? { google: { clientId: config.google.clientId, clientSecret: config.google.clientSecret } }
    : {},
  user: {
    additionalFields: {
      // Never settable by the user (input: false): assigned by the server only
      role: { type: "string", required: false, defaultValue: "user", input: false },
      disabled: { type: "boolean", required: false, defaultValue: false, input: false },
      // Short "about" text shown in the account panel, editable by the user
      about: { type: "string", required: false, defaultValue: "", input: true },
      // V0.6.0: "approved" (may sign in), "pending" (sign-up request waiting for the admin), "rejected"
      status: { type: "string", required: false, defaultValue: "approved", input: false },
      // V0.6.0: language chosen by the user (fr, en, ar): interface after sign-in, e-mails
      lang: { type: "string", required: false, defaultValue: "fr", input: true },   // checked in the hooks
    },
  },
  databaseHooks: {
    user: {
      create: {
        // Accounts are created by an admin (V0.3). Direct sign-up stays possible only for ALLOWED_EMAILS
        // (bootstrap of the first admin); open sign-up comes later (V0.3.x).
        before: async user => {
          const email = String(user.email).toLowerCase();
          const invite = pendingInvites.get(email);
          const signup = pendingSignups.has(email);
          if (!invite && !signup && !isAllowed(email)) {
            throw new APIError("FORBIDDEN", { message: "This e-mail address is not allowed on this site." });
          }
          const role = isAdminEmail(email) ? "admin" : (invite?.role || "user");
          const status = signup && !isAdminEmail(email) ? "pending" : "approved";
          const lang = ["fr", "en", "ar"].includes(user.lang) ? user.lang : "fr";
          return { data: { ...user, role, disabled: false, status, lang } };
        },
      },
      update: {
        before: async data => {
          const { role, disabled, status, ...rest } = data;    // never changeable through the auth API
          if (rest.lang !== undefined && !["fr", "en", "ar"].includes(rest.lang)) delete rest.lang;
          if (typeof rest.about === "string") rest.about = rest.about.slice(0, 500);
          if (typeof rest.name === "string") rest.name = rest.name.slice(0, 100);
          return { data: rest };
        },
      },
    },
    session: {
      create: {
        before: async session => {
          const r = await pool.query(`SELECT disabled, status FROM "user" WHERE id = $1`, [session.userId]);
          if (r.rows[0]?.disabled) throw new APIError("FORBIDDEN", { message: "This account is disabled." });
          // V0.6.0: a sign-up request must be approved by an admin before the first sign-in
          if (r.rows[0]?.status === "pending") throw new APIError("FORBIDDEN", { message: "Your sign-up request is waiting for the administrator's approval." });
          if (r.rows[0]?.status === "rejected") throw new APIError("FORBIDDEN", { message: "Your sign-up request was not accepted." });
          return { data: session };
        },
      },
    },
  },
};

export const auth = betterAuth(options);

export async function hasPassword(userId) {
  const r = await pool.query(`SELECT 1 FROM account WHERE "userId" = $1 AND "providerId" = 'credential' AND password IS NOT NULL LIMIT 1`, [userId]);
  return r.rowCount > 0;
}

export async function migrateAuth() {
  const { runMigrations } = await getMigrations(options);
  await runMigrations();
  // Accounts created before roles existed, or admin list changed: grant "admin" from ADMIN_EMAILS
  if (config.adminEmails.length) {
    await pool.query(
      `UPDATE "user" SET role = 'admin' WHERE lower(email) = ANY($1) AND role IS DISTINCT FROM 'admin'`,
      [config.adminEmails]
    );
  }
  await pool.query(`UPDATE "user" SET role = 'user' WHERE role IS NULL`);
  await pool.query(`UPDATE "user" SET disabled = false WHERE disabled IS NULL`);
  // V0.6.0: accounts created before the sign-up workflow are approved; language defaults to French
  await pool.query(`UPDATE "user" SET status = 'approved' WHERE status IS NULL`);
  await pool.query(`UPDATE "user" SET lang = 'fr' WHERE lang IS NULL`);
}
