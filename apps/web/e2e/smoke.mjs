// End-to-end smoke test: locale routing, sign-up, emailed codes (confirm email, sign in),
// company onboarding (server action). Run against a started server: `npm run e2e -w @payroll/web`.
import { randomUUID } from "node:crypto";
import { nextCode, nextEmail } from "./mailbox.mjs";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const jar = new Map();
const results = [];
const check = (name, ok, extra = "") => { results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  " + extra : ""}`); };

async function req(path, { method = "GET", body, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    redirect: "manual",
    headers: {
      origin: BASE,
      cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
      ...(body ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const i = pair.indexOf("=");
    const k = pair.slice(0, i), v = pair.slice(i + 1);
    if (v === "" || /max-age=0/i.test(c)) jar.delete(k); else jar.set(k, v);
  }
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch {}
  return { status: res.status, location: res.headers.get("location"), text, json };
}

const email = `e2e-${randomUUID().slice(0, 8)}@example.test`;
const password = "correct-horse-battery";

// Locale routing
let r = await req("/", { headers: { "accept-language": "fr-CA,fr;q=0.9" } });
check("/ redirects French browsers to /fr", r.status === 307 && r.location?.endsWith("/fr"), `${r.status} ${r.location}`);
r = await req("/", { headers: { "accept-language": "en-CA" } });
check("/ redirects English browsers to /en", r.location?.endsWith("/en"), r.location ?? "");
r = await req("/fr");
check("/fr renders French", r.text.includes("La paie pour les petites entreprises canadiennes"));

// Unauthenticated access
r = await req("/en/app");
check("/en/app without session sends to sign-in", r.text.includes("/en/sign-in") || r.location?.includes("/en/sign-in"));

// Sign up
r = await req("/api/auth/sign-up/email", { method: "POST", body: { name: "Ana Test", email, password, locale: "fr" } });
check("sign-up", r.status === 200, String(r.status));
r = await req("/api/auth/sign-up/email", { method: "POST", body: { name: "Weak", email: `w-${email}`, password: "short" } });
check("sign-up rejects short password", r.status === 400, String(r.status));

// 2FA required before dashboard
r = await req("/en/app");
check("dashboard without 2FA sends to security page", r.text.includes("/en/app/security"));

// Confirm the email with an emailed code (the only second factor)
r = await req("/api/auth/two-factor/enable", { method: "POST", body: { password, method: "otp" } });
check("turning on two-factor without a code is refused", r.status === 403, String(r.status));
r = await req("/api/auth/two-factor/send-otp", { method: "POST", body: {} });
check("code emailed after sign-up", r.status === 200, `${r.status} ${r.text.slice(0, 120)}`);
let mail = await nextCode(email);
check("code email is in the account's language (French)", mail.subject.startsWith("Votre code Payroll CRM"), mail.subject);
r = await req("/api/auth/two-factor/verify-otp", { method: "POST", body: { code: mail.code === "000000" ? "111111" : "000000" } });
check("wrong code rejected", r.status >= 400, String(r.status));
r = await req("/api/auth/two-factor/verify-otp", { method: "POST", body: { code: mail.code } });
check("emailed code accepted", r.status === 200, `${r.status} ${r.text.slice(0, 120)}`);
r = await req("/api/auth/get-session");
check("email confirmed and two-factor on", r.json?.user?.emailVerified === true && r.json?.user?.twoFactorEnabled === true, JSON.stringify(r.json?.user ?? {}).slice(0, 120));
r = await req("/api/auth/two-factor/disable", { method: "POST", body: { password } });
check("two-factor can't be turned off", r.status === 403, String(r.status));

r = await req("/fr/app");
check("dashboard loads in French after confirming", r.text.includes("Bienvenue") && r.text.includes("Ana Test"));

// Sign out, then sign in again: password, then a new emailed code
await req("/api/auth/sign-out", { method: "POST", body: {} });
jar.clear();
r = await req("/api/auth/sign-in/email", { method: "POST", body: { email, password } });
check("sign-in asks for second factor", r.json?.twoFactorRedirect === true, r.text.slice(0, 120));
r = await req("/en/app");
check("no dashboard before second factor", !r.text.includes("Welcome, Ana"));
r = await req("/api/auth/two-factor/send-otp", { method: "POST", body: {} });
mail = await nextCode(email);
check("sign-in code emailed", r.status === 200 && /^\d{6}$/.test(mail.code));
r = await req("/api/auth/two-factor/verify-otp", { method: "POST", body: { code: mail.code } });
check("second factor completes sign-in", r.status === 200, String(r.status));
r = await req("/en/app");
check("dashboard after full sign-in", r.text.includes("Welcome, Ana"));
r = await req("/api/auth/two-factor/verify-otp", { method: "POST", body: { code: mail.code } });
check("a code works only once", r.status >= 400, String(r.status));

// Forgot password: emailed one-time link, new password, signed out everywhere
r = await req("/en/sign-in");
check("sign-in page links to forgot password", r.text.includes("/en/forgot-password") && r.text.includes("Forgot password?"));
r = await req("/en/forgot-password");
check("forgot-password page renders", r.status === 200 && r.text.includes("Reset your password"));
r = await req("/api/auth/request-password-reset", { method: "POST", body: { email: `nobody-${email}`, redirectTo: "/en/reset-password" } });
check("unknown email gets the same answer (no account lookup)", r.status === 200 && r.json?.status === true, String(r.status));
r = await req("/api/auth/request-password-reset", { method: "POST", body: { email, redirectTo: "/en/reset-password" } });
const resetMail = await nextEmail(email);
const link = /https?:\/\/\S+\/api\/auth\/reset-password\/\S+/.exec(resetMail.text)?.[0];
check("reset link emailed in the account's language", r.status === 200 && resetMail.subject.startsWith("Réinitialiser") && !!link, resetMail.subject);
r = await req(link.replace(/^https?:\/\/[^/]+/, ""));
const token = r.location ? new URL(r.location, BASE).searchParams.get("token") : null;
check("reset link opens the new-password page with a token", r.status === 302 && r.location?.includes("/en/reset-password?token=") && !!token, `${r.status} ${r.location}`);
const newPassword = "brand-new-horse-battery";
r = await req("/api/auth/reset-password", { method: "POST", body: { newPassword, token } });
check("new password saved", r.status === 200, `${r.status} ${r.text.slice(0, 120)}`);
r = await req("/api/auth/reset-password", { method: "POST", body: { newPassword: "another-new-password-1", token } });
check("reset link works only once", r.status === 400, String(r.status));
r = await req("/en/app");
check("reset signs the account out", r.text.includes("/en/sign-in") || r.location?.includes("/en/sign-in"));
jar.clear();
await new Promise((res) => setTimeout(res, 11000)); // sign-in allows 3 tries per 10 s
r = await req("/api/auth/sign-in/email", { method: "POST", body: { email, password } });
check("old password no longer works", r.status === 401, String(r.status));
r = await req("/api/auth/sign-in/email", { method: "POST", body: { email, password: newPassword } });
check("new password works (then asks for the emailed code)", r.json?.twoFactorRedirect === true, r.text.slice(0, 120));
await req("/api/auth/two-factor/send-otp", { method: "POST", body: {} });
r = await req("/api/auth/two-factor/verify-otp", { method: "POST", body: { code: (await nextCode(email)).code } });
check("signed in again after the reset", r.status === 200, String(r.status));

// Create a company through the real onboarding form (server action, no-JS submission)
r = await req("/en/app/onboarding");
const hidden = [...r.text.matchAll(/<input type="hidden" name="(\$ACTION[^"]*)"(?: value="([^"]*)")?/g)];
check("onboarding form renders with server action", hidden.length > 0 && r.text.includes("Quebec payroll is coming soon"));
const fd = new FormData();
for (const [, n, v] of hidden) fd.append(n, (v ?? "").replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
fd.append("lang", "en"); fd.append("legalName", "Maple Bakery Inc."); fd.append("province", "ON");
let res = await fetch(BASE + "/en/app/onboarding", { method: "POST", redirect: "manual", body: fd,
  headers: { origin: BASE, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
check("company created and redirected to dashboard", res.status === 303 && res.headers.get("location")?.includes("/en/app"), `${res.status} ${res.headers.get("location")}`);
r = await req("/en/app");
check("dashboard lists the new company", r.text.includes("Maple Bakery Inc.") && r.text.includes("Ontario"));

const fdQc = new FormData();
for (const [, n, v] of hidden) fdQc.append(n, (v ?? "").replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
fdQc.append("lang", "en"); fdQc.append("legalName", "Quebec Co"); fdQc.append("province", "QC");
res = await fetch(BASE + "/en/app/onboarding", { method: "POST", redirect: "manual", body: fdQc,
  headers: { origin: BASE, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
r = await req("/en/app");
const qcBody = await res.text();
check("Quebec company rejected with a friendly message", !r.text.includes("Quebec Co") && res.status === 200 && qcBody.includes("Quebec payroll is coming soon. For now"), String(res.status));

r = await req("/api/auth/sign-in/email", { method: "POST", body: { email, password: "wrong-password-123" } });
check("wrong password rejected", r.status === 401, String(r.status));

console.log(results.join("\n"));
console.log(`\nE2E_EMAIL=${email}`);
process.exit(results.some((l) => l.startsWith("FAIL")) ? 1 : 0);
