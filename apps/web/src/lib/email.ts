import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

export type Email = { to: string; subject: string; text: string; html: string };

/** "Payroll CRM <codes@example.com>" → name and address. */
function parseFrom(from: string) {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return m ? { name: m[1]!, email: m[2]! } : { name: "", email: from.trim() };
}

let smtp: Transporter | undefined;

/**
 * Sends one email, through the first provider that is configured:
 * 1. SMTP (SMTP_USER + SMTP_PASSWORD): a Gmail account with an app password by default
 *    (smtp.gmail.com:465), or any server via SMTP_HOST / SMTP_PORT. Emails anyone, no domain needed.
 * 2. Resend (RESEND_API_KEY): its shared sender only reaches the Resend account's own address
 *    until EMAIL_FROM is on a domain verified in Resend.
 * 3. Mailpit's HTTP API (MAILPIT_URL, e.g. http://localhost:8025), for local development.
 * 4. The server log, outside production. In production it throws: codes must never vanish.
 */
export async function sendEmail(mail: Email): Promise<void> {
  const smtpUser = process.env["SMTP_USER"];
  const smtpPassword = process.env["SMTP_PASSWORD"];
  const resendKey = process.env["RESEND_API_KEY"];
  const mailpit = process.env["MAILPIT_URL"];

  if (smtpUser && smtpPassword) {
    const port = Number(process.env["SMTP_PORT"] || 465);
    smtp ??= nodemailer.createTransport({
      host: process.env["SMTP_HOST"] || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: smtpUser, pass: smtpPassword },
    });
    // Gmail sends only as the signed-in account, so the address defaults to SMTP_USER.
    const from = process.env["EMAIL_FROM"] || `Payroll CRM <${smtpUser}>`;
    await smtp.sendMail({ from, to: mail.to, subject: mail.subject, text: mail.text, html: mail.html });
    return;
  }
  const from = process.env["EMAIL_FROM"] || "Payroll CRM <onboarding@resend.dev>";
  if (resendKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }),
    });
    if (!res.ok) throw new Error(`Resend refused the email (${res.status}): ${await res.text()}`);
    return;
  }
  if (mailpit) {
    const f = parseFrom(from);
    const res = await fetch(`${mailpit.replace(/\/$/, "")}/api/v1/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ From: { Email: f.email, Name: f.name }, To: [{ Email: mail.to }], Subject: mail.subject, Text: mail.text, HTML: mail.html }),
    });
    if (!res.ok) throw new Error(`Mailpit refused the email (${res.status}): ${await res.text()}`);
    return;
  }
  if (process.env.NODE_ENV !== "production") {
    console.info(`[email] to ${mail.to}: ${mail.subject}\n${mail.text}`);
    return;
  }
  throw new Error("No email provider configured: set SMTP_USER and SMTP_PASSWORD, or RESEND_API_KEY");
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * The sign-in / sign-up code, in the person's language. `confirming` is the first code, which
 * also confirms the email address.
 */
export function codeEmail(to: string, name: string, code: string, opts: { locale: string; confirming: boolean; minutes: number }): Email {
  const fr = opts.locale === "fr";
  const first = name.split(" ")[0] || name;
  const subject = fr ? `Votre code Payroll CRM : ${code}` : `Your Payroll CRM code: ${code}`;
  const why = fr
    ? opts.confirming ? "Entrez ce code pour confirmer votre adresse courriel et terminer la création de votre compte." : "Entrez ce code pour terminer votre connexion."
    : opts.confirming ? "Enter this code to confirm your email address and finish setting up your account." : "Enter this code to finish signing in.";
  const expires = fr ? `Il expire dans ${opts.minutes} minutes.` : `It expires in ${opts.minutes} minutes.`;
  const notYou = fr
    ? "Si vous n'avez rien demandé, ignorez ce courriel. Si quelqu'un essaie de se connecter avec votre mot de passe, changez-le."
    : "If you didn't ask for this, ignore this email. If someone is trying to sign in with your password, change it.";
  const hello = fr ? `Bonjour ${first},` : `Hi ${first},`;
  const text = `${hello}\n\n${why}\n\n${code}\n\n${expires}\n\n${notYou}\n\nPayroll CRM`;
  const html = `<!doctype html><html lang="${fr ? "fr" : "en"}"><body style="margin:0;padding:24px;background:#f8fafc;font-family:Helvetica,Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px"><tr><td style="padding:28px">
<p style="margin:0 0 4px;font-size:13px;color:#047857;font-weight:bold">Payroll CRM</p>
<p style="margin:16px 0 8px">${escapeHtml(hello)}</p>
<p style="margin:0 0 20px">${why}</p>
<p style="margin:0 0 20px;font-size:32px;font-weight:bold;letter-spacing:8px;font-family:Menlo,Consolas,monospace">${code}</p>
<p style="margin:0 0 20px;color:#475569">${expires}</p>
<p style="margin:0;font-size:13px;color:#64748b">${notYou}</p>
</td></tr></table></body></html>`;
  return { to, subject, text, html };
}

/** "Reset your password" with a one-time link, in the person's language. */
export function resetEmail(to: string, name: string, url: string, opts: { locale: string; minutes: number }): Email {
  const fr = opts.locale === "fr";
  const first = name.split(" ")[0] || name;
  const hello = fr ? `Bonjour ${first},` : `Hi ${first},`;
  const subject = fr ? "Réinitialiser votre mot de passe Payroll CRM" : "Reset your Payroll CRM password";
  const why = fr ? "Quelqu'un a demandé à réinitialiser le mot de passe de votre compte Payroll CRM. Pour choisir un nouveau mot de passe, ouvrez ce lien :" : "Someone asked to reset the password for your Payroll CRM account. To choose a new password, open this link:";
  const button = fr ? "Choisir un nouveau mot de passe" : "Choose a new password";
  const expires = fr ? `Le lien fonctionne une seule fois et expire dans ${opts.minutes} minutes. Vous recevrez encore un code par courriel à la connexion.` : `The link works once and expires in ${opts.minutes} minutes. You'll still get a code by email when you sign in.`;
  const notYou = fr ? "Si vous n'avez rien demandé, ignorez ce courriel : votre mot de passe ne change pas." : "If you didn't ask for this, ignore this email: your password stays the same.";
  const text = `${hello}\n\n${why}\n\n${url}\n\n${expires}\n\n${notYou}\n\nPayroll CRM`;
  const html = `<!doctype html><html lang="${fr ? "fr" : "en"}"><body style="margin:0;padding:24px;background:#f8fafc;font-family:Helvetica,Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px"><tr><td style="padding:28px">
<p style="margin:0 0 4px;font-size:13px;color:#047857;font-weight:bold">Payroll CRM</p>
<p style="margin:16px 0 8px">${escapeHtml(hello)}</p>
<p style="margin:0 0 20px">${why}</p>
<p style="margin:0 0 20px"><a href="${escapeHtml(url)}" style="display:inline-block;background:#047857;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">${button}</a></p>
<p style="margin:0 0 20px;font-size:13px;color:#475569;word-break:break-all">${escapeHtml(url)}</p>
<p style="margin:0 0 20px;color:#475569">${expires}</p>
<p style="margin:0;font-size:13px;color:#64748b">${notYou}</p>
</td></tr></table></body></html>`;
  return { to, subject, text, html };
}
