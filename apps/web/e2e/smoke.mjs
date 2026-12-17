// End-to-end smoke test: locale routing, sign-up, required 2FA, sign-in with TOTP,
// company onboarding (server action). Run against a started server: `npm run e2e -w @payroll/web`.
import { createHmac, randomUUID } from "node:crypto";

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

function base32Decode(s) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of s.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
function totp(secret, offset = 0) {
  const counter = Math.floor(Date.now() / 30000) + offset;
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, "0");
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

// Enable 2FA
r = await req("/api/auth/two-factor/enable", { method: "POST", body: { password, method: "totp" } });
const secret = r.json?.totpURI ? new URL(r.json.totpURI).searchParams.get("secret") : null;
check("2FA enable returns TOTP URI + backup codes", !!secret && r.json.backupCodes?.length > 0);
r = await req("/api/auth/two-factor/verify-totp", { method: "POST", body: { code: "000000" } });
check("wrong TOTP code rejected", r.status >= 400, String(r.status));
r = await req("/api/auth/two-factor/verify-totp", { method: "POST", body: { code: totp(secret) } });
check("correct TOTP code accepted", r.status === 200, `${r.status} ${r.text.slice(0, 120)}`);

r = await req("/fr/app");
check("dashboard loads in French after 2FA", r.text.includes("Bienvenue") && r.text.includes("Ana Test"));

// Sign out, then sign in again with 2FA
await req("/api/auth/sign-out", { method: "POST", body: {} });
jar.clear();
r = await req("/api/auth/sign-in/email", { method: "POST", body: { email, password } });
check("sign-in asks for second factor", r.json?.twoFactorRedirect === true, r.text.slice(0, 120));
r = await req("/en/app");
check("no dashboard before second factor", !r.text.includes("Welcome, Ana"));
r = await req("/api/auth/two-factor/verify-totp", { method: "POST", body: { code: totp(secret) } });
check("second factor completes sign-in", r.status === 200, String(r.status));
r = await req("/en/app");
check("dashboard after full sign-in", r.text.includes("Welcome, Ana"));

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
