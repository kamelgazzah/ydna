// E-mail templates (French for now; centralized translations come with V0.8).
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const FALLBACK = {
  fr: "Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :",
  en: "If the button does not work, copy this link into your browser:",
  ar: "إذا لم يعمل الزر، انسخ هذا الرابط في متصفّحك:",
};

function layout({ title, intro, button, url, outro, lang = "fr" }) {
  const dir = lang === "ar" ? "rtl" : "ltr";
  const html = `<!DOCTYPE html><html lang="${lang}" dir="${dir}"><body style="margin:0;background:#0b1a2a;font-family:Arial,Helvetica,sans-serif;color:#e8eef4;direction:${dir}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b1a2a;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#12263b;border-radius:16px;padding:32px">
<tr><td style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#3fd1bd;padding-bottom:8px">SmartDNA</td></tr>
<tr><td style="font-size:24px;font-weight:bold;color:#ffffff;padding-bottom:16px">${esc(title)}</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#c9d6e2;padding-bottom:24px">${intro}</td></tr>
<tr><td align="center" style="padding-bottom:24px"><a href="${esc(url)}" style="display:inline-block;background:#12a594;color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 28px;border-radius:999px">${esc(button)}</a></td></tr>
<tr><td style="font-size:13px;line-height:1.6;color:#9fb2c4;padding-bottom:12px">${outro}</td></tr>
<tr><td style="font-size:12px;color:#9fb2c4;word-break:break-all">${FALLBACK[lang] || FALLBACK.fr}<br><a href="${esc(url)}" style="color:#3fd1bd">${esc(url)}</a></td></tr>
</table></td></tr></table></body></html>`;
  return html;
}

export function invitationEmail({ name, url, invitedBy }) {
  const hello = name ? `Bonjour ${esc(name)},` : "Bonjour,";
  return {
    subject: "Votre compte YDNA — définissez votre mot de passe",
    text: `${name ? `Bonjour ${name},` : "Bonjour,"}\n\nUn compte a été créé pour vous sur SmartDNA${invitedBy ? ` par ${invitedBy}` : ""}.\nPour l'activer, définissez votre mot de passe (lien valable 24 heures, utilisable une seule fois) :\n${url}\n\nSi vous n'attendiez pas ce message, ignorez-le.`,
    html: layout({
      title: "Bienvenue sur YDNA",
      intro: `${hello}<br><br>Un compte a été créé pour vous sur SmartDNA. Pour l’activer, choisissez votre mot de passe.`,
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

export function testEmail({ by, version, appUrl, via = "l’API Gmail" }) {
  return {
    subject: `SmartDNA — test d’envoi (V${version})`,
    text: `Ce message confirme que l'envoi d'e-mails de SmartDNA par ${via} fonctionne.\nEnvoyé le ${new Date().toISOString()} par ${by}.`,
    html: layout({
      title: "Test d’envoi réussi",
      intro: `L’envoi d’e-mails de SmartDNA par ${esc(via)} fonctionne.<br>Version V${esc(version)} — demandé par ${esc(by)}.`,
      button: "Ouvrir YDNA", url: appUrl,
      outro: `Envoyé le ${esc(new Date().toLocaleString("fr-FR", { timeZone: "Africa/Tunis" }))}.`,
    }),
  };
}

// ---- V0.6.0: sign-up workflow (sent only when e-mail sending is configured, see signup.js) ----
// To the admins (French: administration language)
export function signupAdminEmail({ name, email, lineage, url }) {
  return {
    subject: `YDNA — nouvelle demande d’inscription : ${name}`,
    text: `Nouvelle demande d'inscription sur YDNA.

Nom : ${name}
E-mail : ${email}
Filiation : ${lineage}

À valider dans Administration → Demandes d'inscription :
${url}`,
    html: layout({
      title: "Nouvelle demande d’inscription",
      intro: `<b>${esc(name)}</b> (${esc(email)})<br>${esc(lineage)}`,
      button: "Voir la demande", url,
      outro: "Approuvez-la (rattachée à une personne de l’arbre ou comme invité) ou refusez-la dans Administration → Demandes d’inscription.",
    }),
  };
}

const DECISION = {
  fr: {
    approved: ["YDNA — votre compte est validé", "Compte validé", "Bonjour {name},", "Votre demande d’inscription sur YDNA a été acceptée. Vous pouvez maintenant vous connecter avec votre adresse e-mail et votre mot de passe.", "Me connecter", "Votre tableau de bord (Mon espace) indique si vous avez été rattaché(e) à l’arbre généalogique de votre famille."],
    rejected: ["YDNA — votre demande d’inscription", "Demande non acceptée", "Bonjour {name},", "Votre demande d’inscription sur YDNA n’a pas été acceptée.{reason}", "Le site public", "Vos informations seront effacées dans 30 jours. Pour toute question, répondez à ce message."],
    reason: " Motif : ",
  },
  en: {
    approved: ["YDNA — your account is approved", "Account approved", "Hello {name},", "Your YDNA sign-up request has been accepted. You can now sign in with your e-mail address and password.", "Sign in", "Your dashboard (My space) shows whether you have been linked to your family tree."],
    rejected: ["YDNA — your sign-up request", "Request not accepted", "Hello {name},", "Your YDNA sign-up request was not accepted.{reason}", "The public site", "Your information will be deleted within 30 days. For any question, reply to this message."],
    reason: " Reason: ",
  },
  ar: {
    approved: ["YDNA — تمّ قبول حسابك", "تمّ قبول الحساب", "مرحبًا {name}،", "تمّ قبول طلب تسجيلك في YDNA. يمكنك الآن تسجيل الدخول ببريدك الإلكتروني وكلمة المرور.", "تسجيل الدخول", "تُبيّن لوحتك (فضائي) إن تمّ ربطك بشجرة عائلتك."],
    rejected: ["YDNA — طلب تسجيلك", "لم يُقبل الطلب", "مرحبًا {name}،", "لم يُقبل طلب تسجيلك في YDNA.{reason}", "الموقع العام", "ستُحذف معلوماتك خلال 30 يومًا. لأيّ سؤال، أجب على هذه الرسالة."],
    reason: " السبب: ",
  },
};

// To the user, in the language he chose at sign-up
export function signupDecisionEmail({ lang, name, approved, reason, url }) {
  const L = DECISION[lang] || DECISION.fr;
  const [subject, title, hello, body, button, outro] = L[approved ? "approved" : "rejected"];
  const why = !approved && reason ? L.reason + reason : "";
  const h = hello.replace("{name}", name || "");
  const b = body.replace("{reason}", why);
  return {
    subject,
    text: `${h}

${b}

${url}

${outro}`,
    html: layout({ title, intro: `${esc(h)}<br><br>${esc(b)}`, button, url, outro: esc(outro), lang }),
  };
}


// V0.8.37 — answer to a message sent from the public site, in the visitor's language (Chinese and Turkish: English)
const REPLY = {
  fr: { subject: "Réponse à votre message — {site}", title: "Réponse à votre message", hello: "Bonjour {name},", hi: "Bonjour,", yours: "Votre message :", answer: "Réponse de {who} :", button: "Retourner sur le site",
        outro: "Vous pouvez répondre directement à cet e-mail. Votre adresse n’a servi qu’à vous répondre ; elle est effacée au bout de 12 mois." },
  en: { subject: "Answer to your message — {site}", title: "Answer to your message", hello: "Hello {name},", hi: "Hello,", yours: "Your message:", answer: "Answer from {who}:", button: "Back to the site",
        outro: "You can reply directly to this e-mail. Your address was only used to answer you; it is erased after 12 months." },
  ar: { subject: "ردّ على رسالتك — {site}", title: "ردّ على رسالتك", hello: "مرحبًا {name}،", hi: "مرحبًا،", yours: "رسالتك:", answer: "ردّ {who}:", button: "العودة إلى الموقع",
        outro: "يمكنك الرد مباشرة على هذه الرسالة. لم يُستخدم عنوانك إلا للرد عليك، ويُمحى بعد 12 شهرًا." },
};
export function inquiryReplyEmail({ lang, name, message, reply, who, url, site = "Msaken DNA" }) {
  const l = lang === "fr" || lang === "ar" ? lang : "en";
  const L = REPLY[l];
  const hello = name ? L.hello.replace("{name}", name) : L.hi;
  const answer = L.answer.replace("{who}", who);
  const quote = s => esc(s).replace(/\n/g, "<br>");
  return {
    subject: L.subject.replace("{site}", site),
    text: `${hello}\n\n${answer}\n\n${reply}\n\n${L.yours}\n> ${String(message).replace(/\n/g, "\n> ")}\n\n${url}\n\n${L.outro}`,
    html: layout({ title: L.title, lang: l, button: L.button, url, outro: esc(L.outro),
      intro: `${esc(hello)}<br><br><strong>${esc(answer)}</strong><br>${quote(reply)}<br><br><span style="color:#9fb2c4">${esc(L.yours)}</span><br><span style="color:#9fb2c4;font-style:italic">${quote(message)}</span>` }),
  };
}
