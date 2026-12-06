// E-mail templates (French for now; centralized translations come with V0.8).
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function layout({ title, intro, button, url, outro }) {
  const html = `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#0b1a2a;font-family:Arial,Helvetica,sans-serif;color:#e8eef4">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b1a2a;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#12263b;border-radius:16px;padding:32px">
<tr><td style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#3fd1bd;padding-bottom:8px">YDNA · Msaken DNA</td></tr>
<tr><td style="font-size:24px;font-weight:bold;color:#ffffff;padding-bottom:16px">${esc(title)}</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#c9d6e2;padding-bottom:24px">${intro}</td></tr>
<tr><td align="center" style="padding-bottom:24px"><a href="${esc(url)}" style="display:inline-block;background:#12a594;color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 28px;border-radius:999px">${esc(button)}</a></td></tr>
<tr><td style="font-size:13px;line-height:1.6;color:#9fb2c4;padding-bottom:12px">${outro}</td></tr>
<tr><td style="font-size:12px;color:#9fb2c4;word-break:break-all">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br><a href="${esc(url)}" style="color:#3fd1bd">${esc(url)}</a></td></tr>
</table></td></tr></table></body></html>`;
  return html;
}

export function invitationEmail({ name, url, invitedBy }) {
  const hello = name ? `Bonjour ${esc(name)},` : "Bonjour,";
  return {
    subject: "Votre compte YDNA — définissez votre mot de passe",
    text: `${name ? `Bonjour ${name},` : "Bonjour,"}\n\nUn compte a été créé pour vous sur YDNA (Msaken DNA)${invitedBy ? ` par ${invitedBy}` : ""}.\nPour l'activer, définissez votre mot de passe (lien valable 24 heures, utilisable une seule fois) :\n${url}\n\nSi vous n'attendiez pas ce message, ignorez-le.`,
    html: layout({
      title: "Bienvenue sur YDNA",
      intro: `${hello}<br><br>Un compte a été créé pour vous sur la plateforme YDNA (Msaken DNA). Pour l’activer, choisissez votre mot de passe.`,
      button: "Définir mon mot de passe", url,
      outro: "Ce lien est valable 24 heures et ne peut servir qu’une fois. Si vous n’attendiez pas ce message, ignorez-le.",
    }),
  };
}

export function resetEmail({ name, url }) {
  const hello = name ? `Bonjour ${esc(name)},` : "Bonjour,";
  return {
    subject: "YDNA — réinitialisation de votre mot de passe",
    text: `${name ? `Bonjour ${name},` : "Bonjour,"}\n\nVous avez demandé à réinitialiser votre mot de passe YDNA. Lien valable 24 heures, utilisable une seule fois :\n${url}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe actuel reste valable.`,
    html: layout({
      title: "Nouveau mot de passe",
      intro: `${hello}<br><br>Vous avez demandé à réinitialiser votre mot de passe YDNA.`,
      button: "Choisir un nouveau mot de passe", url,
      outro: "Ce lien est valable 24 heures et ne peut servir qu’une fois. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : votre mot de passe actuel reste valable.",
    }),
  };
}

export function testEmail({ by, version, appUrl }) {
  return {
    subject: `YDNA — test d’envoi (V${version})`,
    text: `Ce message confirme que l'envoi d'e-mails de YDNA par l'API Gmail fonctionne.\nEnvoyé le ${new Date().toISOString()} par ${by}.`,
    html: layout({
      title: "Test d’envoi réussi",
      intro: `L’envoi d’e-mails de YDNA par l’API Gmail fonctionne.<br>Version V${esc(version)} — demandé par ${esc(by)}.`,
      button: "Ouvrir YDNA", url: appUrl,
      outro: `Envoyé le ${esc(new Date().toLocaleString("fr-FR", { timeZone: "Africa/Tunis" }))}.`,
    }),
  };
}
