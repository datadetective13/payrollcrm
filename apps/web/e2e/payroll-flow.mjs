// End-to-end demo flow against a running server, submitting the real forms
// (server actions, as a browser without JavaScript would):
// sign-up + 2FA → company → payroll settings → sample employees → pay run → approve →
// simulated bank → paystub → reports. Run: `npm run e2e:flow -w @payroll/web`.
import { createHmac, randomUUID } from "node:crypto";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const jar = new Map();
const results = [];
const check = (name, ok, extra = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  " + extra : ""}`);
const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
const decode = (s) => s.replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&#x27;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">");

function store(res) {
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const i = pair.indexOf("=");
    const k = pair.slice(0, i), v = pair.slice(i + 1);
    if (v === "" || /max-age=0/i.test(c)) jar.delete(k); else jar.set(k, v);
  }
}

async function get(path) {
  const res = await fetch(BASE + path, { redirect: "manual", headers: { cookie: cookie() } });
  store(res);
  // Drop React's text separators so adjacent pieces like "Eve" + "Nguyen" read as one string.
  return { status: res.status, location: res.headers.get("location"), text: (await res.text()).replaceAll("<!-- -->", "") };
}

async function api(path, body) {
  const res = await fetch(BASE + path, { method: "POST", redirect: "manual", headers: { origin: BASE, cookie: cookie(), "content-type": "application/json" }, body: JSON.stringify(body) });
  store(res);
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text };
}

/** Finds the form on `path` whose submit button says `buttonText`, fills `fields`, and submits it. */
async function submitForm(path, buttonText, fields = {}) {
  const page = await get(path);
  const forms = [...page.text.matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0]);
  const form = forms.find((f) => f.includes(`>${buttonText}<`));
  if (!form) throw new Error(`No form with button "${buttonText}" on ${path}`);
  const fd = new FormData();
  for (const m of form.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const name = /name="([^"]*)"/.exec(m[0])?.[1];
    const value = /value="([^"]*)"/.exec(m[0])?.[1] ?? "";
    if (name) fd.append(decode(name), decode(value));
  }
  // Pre-checked checkboxes and pre-filled inputs, as a browser would send them.
  for (const m of form.matchAll(/<input[^>]*>/g)) {
    const tag = m[0];
    if (/type="hidden"/.test(tag)) continue;
    const name = /name="([^"]*)"/.exec(tag)?.[1];
    if (!name || name in fields) continue;
    if (/type="checkbox"/.test(tag)) { if (/checked/.test(tag)) fd.append(name, "on"); continue; }
    const value = /value="([^"]*)"/.exec(tag)?.[1];
    if (value !== undefined && !/type="radio"/.test(tag)) fd.append(name, decode(value));
    if (/type="radio"/.test(tag) && /checked/.test(tag)) fd.append(name, decode(value ?? ""));
  }
  for (const m of form.matchAll(/<select[^>]*name="([^"]*)"[\s\S]*?<\/select>/g)) {
    if (m[1] in fields) continue;
    const selected = /<option[^>]*value="([^"]*)"[^>]*selected/.exec(m[0]) ?? /<option[^>]*value="([^"]*)"/.exec(m[0]);
    if (selected) fd.append(m[1], selected[1]);
  }
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  const res = await fetch(BASE + path, { method: "POST", redirect: "manual", body: fd, headers: { origin: BASE, cookie: cookie() } });
  store(res);
  return { status: res.status, location: res.headers.get("location"), text: await res.text() };
}

function totp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac("sha1", key).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

// 1. Account with 2FA
const email = `flow-${randomUUID().slice(0, 8)}@example.test`;
const password = "correct-horse-battery";
await api("/api/auth/sign-up/email", { name: "Demo Owner", email, password });
const enable = await api("/api/auth/two-factor/enable", { password, method: "totp" });
const secret = new URL(enable.json.totpURI).searchParams.get("secret");
const verified = await api("/api/auth/two-factor/verify-totp", { code: totp(secret) });
check("account with 2FA", verified.status === 200);

// 2. Company → lands on payroll settings
let r = await submitForm("/en/app/onboarding", "Create company", { legalName: "Maple Bakery Inc.", province: "ON" });
const companyPath = r.location?.replace(/\/settings$/, "");
check("company created, sent to payroll settings", r.status === 303 && /\/en\/app\/c\/[0-9a-f-]+\/settings$/.test(r.location ?? ""), r.location ?? String(r.status));

// 3. Settings: invalid CRA number shows an error, then a valid save
r = await submitForm(`${companyPath}/settings`, "Save", { craPayrollAccount: "12345", bankInstitution: "001", bankTransit: "12345", bankAccount: "7654321", padAccepted: "on", padSignerName: "Demo Owner", payFrequency: "BIWEEKLY" });
check("invalid CRA account rejected with a message", r.status === 200 && r.text.includes("123456789RP0001"));
r = await submitForm(`${companyPath}/settings`, "Save", { craPayrollAccount: "123456789RP0001", bankInstitution: "001", bankTransit: "12345", bankAccount: "7654321", padAccepted: "on", padSignerName: "Demo Owner", payFrequency: "BIWEEKLY" });
check("payroll settings saved", r.status === 303, `${r.status} ${r.location}`);

// 4. Sample employees + one added by hand (with a bad SIN first)
r = await submitForm(companyPath, "Add sample employees");
check("sample employees added", r.status === 303 && (await get(`${companyPath}/employees`)).text.includes("Chloé"));
const newEmp = { firstName: "Eve", lastName: "Nguyen", startDate: "2026-02-02", payType: "SALARY", payRate: "61000", bankInstitution: "002", bankTransit: "11111", bankAccount: "3141592" };
r = await submitForm(`${companyPath}/employees/new`, "Save employee", { ...newEmp, sin: "123 456 789" });
check("invalid SIN rejected", r.status === 200 && r.text.includes("SIN is not valid"));
r = await submitForm(`${companyPath}/employees/new`, "Save employee", { ...newEmp, sin: "130 692 544" });
const employees = await get(`${companyPath}/employees`);
check("employee added; SIN and bank masked in the list", r.status === 303 && employees.text.includes("Eve Nguyen") && !employees.text.includes("130692544") && !employees.text.includes("3141592"));

// 5. Pay run: calculate (draft) → approve → simulate bank
r = await submitForm(`${companyPath}/payruns/new`, "Calculate", { payDate: "2026-12-24", periodStart: "2026-12-06", periodEnd: "2026-12-19" });
const runPath = r.location?.split("?")[0];
check("draft pay run calculated", r.status === 303 && /\/payruns\/[0-9a-f-]+$/.test(runPath ?? "") && (r.location ?? "").endsWith("?done=calculated"), r.location ?? String(r.status));
let run = await get(runPath);
check("draft shows all 5 employees and isn't paid", ["Ana Silva", "Ben Tremblay", "Chloé Martin", "Dev Patel", "Eve Nguyen"].every((n) => run.text.includes(n)) && run.text.includes("Draft"));
r = await submitForm(runPath, "Approve payroll");
run = await get(runPath);
check("approved: employer debit pending", run.text.includes("Approved, waiting for funds") && run.text.includes("Debit from employer"));
r = await submitForm(runPath, "Fast-forward to payday");
run = await get(runPath);
const deposits = (run.text.match(/>Deposit to employee/g) ?? []).length; // rendered HTML only, not the hydration payload
check("paid: 5 deposits settled and CRA remittance due Jan 15", run.text.includes(">Paid<") && deposits === 5 && run.text.includes("Jan 15, 2027"), `deposits=${deposits}`);

// 6. Paystub and reports
const stubHref = /href="([^"]*\/stubs\/[0-9a-f-]+)"/.exec(run.text)?.[1];
const stub = await get(stubHref);
check("paystub shows earnings, deductions, net, plain-language explanation and CRA factors", stub.text.includes("Statement of earnings") && stub.text.includes("Year to date") && stub.text.includes("Tax is worked out as if") && stub.text.includes("regular.federal.K2"));
const fr = await get(stubHref.replace("/en/", "/fr/"));
check("paystub in French", fr.text.includes("Relevé de paie") && fr.text.includes("Paie nette"));
const reports = await get(`${companyPath}/reports?year=2026`);
check("reports: register lists employees, remittance for 2026-12", reports.text.includes("Dev Patel") && reports.text.includes("2026-12"));

// 7. Demo company: 6 months of history and a dashboard with things to look at
r = await submitForm("/en/app", "Create demo company");
const demoPath = r.location?.split("?")[0];
const demo = await get(demoPath ?? "/");
check("demo company: dashboard with tiles, chart and attention items",
  r.status === 303 && demo.text.includes("Maple Street Bakery") && demo.text.includes("Next payday") &&
  demo.text.includes("Payroll cost by month") && demo.text.includes("Ben Tremblay") && demo.text.includes("bounced"), r.location ?? String(r.status));
const demoRuns = await get(`${demoPath}/payruns`);
check("demo company has 14 pay runs (13 paid, 1 bounced)", (demoRuns.text.match(/>Paid</g) ?? []).length === 13 && demoRuns.text.includes(">Funding failed<"));

// 8. Another user can't see this company
jar.clear();
const other = `other-${randomUUID().slice(0, 8)}@example.test`;
await api("/api/auth/sign-up/email", { name: "Other", email: other, password });
const en2 = await api("/api/auth/two-factor/enable", { password, method: "totp" });
await api("/api/auth/two-factor/verify-totp", { code: totp(new URL(en2.json.totpURI).searchParams.get("secret")) });
const blocked = await get(runPath);
check("another account gets not-found for this pay run", !blocked.text.includes("Dev Patel"));

console.log(results.join("\n"));
process.exit(results.some((l) => l.startsWith("FAIL")) ? 1 : 0);
