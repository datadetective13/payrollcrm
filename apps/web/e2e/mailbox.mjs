// Reads emailed sign-in codes from Mailpit, which catches the app's mail locally.
// Start the app with MAILPIT_URL=http://localhost:8025 so it sends there.
const MAILPIT = (process.env.MAILPIT_URL ?? "http://localhost:8025").replace(/\/$/, "");

/** Waits for the next email to `to`, then deletes it so the next wait sees only new mail. */
export async function nextEmail(to, timeoutMs = 15000) {
  const query = encodeURIComponent(`to:"${to}"`);
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${query}&limit=1`);
    const msg = (await res.json()).messages?.[0];
    if (msg) {
      const full = await (await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`)).json();
      await fetch(`${MAILPIT}/api/v1/search?query=${query}`, { method: "DELETE" });
      return { subject: msg.Subject, text: full.Text };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No email for ${to} within ${timeoutMs} ms (is Mailpit running and MAILPIT_URL set on the server?)`);
}

/** The 6-digit code from the next sign-up / sign-in email to `to`. */
export async function nextCode(to, timeoutMs = 15000) {
  const mail = await nextEmail(to, timeoutMs);
  const code = /\b(\d{6})\b/.exec(mail.subject)?.[1];
  if (!code) throw new Error(`No code in "${mail.subject}"`);
  return { code, subject: mail.subject };
}
