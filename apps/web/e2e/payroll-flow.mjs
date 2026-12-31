// End-to-end demo flow against a running server, submitting the real forms
// (server actions, as a browser without JavaScript would):
// sign-up + 2FA → company → payroll settings → sample employees → pay run → approve →
// simulated bank → paystub → reports. Run: `npm run e2e:flow -w @payroll/web`.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { nextCode } from "./mailbox.mjs";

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

/** Asks for an emailed code for the signed-in account and enters it (confirms the email). */
async function confirmEmail(address) {
  await api("/api/auth/two-factor/send-otp", {});
  return api("/api/auth/two-factor/verify-otp", { code: (await nextCode(address)).code });
}

// 1. Account with 2FA
const email = `flow-${randomUUID().slice(0, 8)}@example.test`;
const password = "correct-horse-battery";
await api("/api/auth/sign-up/email", { name: "Demo Owner", email, password });
const verified = await confirmEmail(email);
check("account confirmed with an emailed code", verified.status === 200, String(verified.status));

// 2. Company → lands on payroll settings
let r = await submitForm("/en/app/onboarding", "Create company", { legalName: "Maple Bakery Inc.", province: "ON" });
const companyPath = r.location?.replace(/\/settings$/, "");
check("company created, sent to payroll settings", r.status === 303 && /\/en\/app\/c\/[0-9a-f-]+\/settings$/.test(r.location ?? ""), r.location ?? String(r.status));

// 3. Settings: invalid CRA number shows an error, then a valid save
r = await submitForm(`${companyPath}/settings`, "Save", { craPayrollAccount: "12345", bankInstitution: "001", bankTransit: "12345", bankAccount: "7654321", padAccepted: "on", padSignerName: "Demo Owner", payFrequency: "BIWEEKLY" });
check("invalid CRA account rejected with a message", r.status === 200 && r.text.includes("123456789RP0001"));
r = await submitForm(`${companyPath}/settings`, "Save", { craPayrollAccount: "123456789RP0001", bankInstitution: "001", bankTransit: "12345", bankAccount: "7654321", padAccepted: "on", padSignerName: "Demo Owner", payFrequency: "BIWEEKLY" });
check("payroll settings saved", r.status === 303, `${r.status} ${r.location}`);
r = await submitForm(`${companyPath}/settings`, "Save company details", { postalCode: "x1", addressLine1: "212 Maple Street", city: "Toronto" });
check("bad postal code rejected", r.status === 200 && r.text.includes("postal code like"));
r = await submitForm(`${companyPath}/settings`, "Save company details", { legalName: "Maple Bakery Inc.", addressLine1: "212 Maple Street", addressLine2: "Unit 4", city: "Toronto", postalCode: "m4m2t6", phone: "416-555-0142" });
let overview = await get(companyPath);
check("company details saved and shown on the overview", r.status === 303 && overview.text.includes("212 Maple Street, Unit 4") && overview.text.includes("Toronto, ON M4M 2T6") && overview.text.includes("123456789RP0001"));

// 4. Sample employees + one added by hand (with a bad SIN first)
r = await submitForm(companyPath, "Add sample employees");
check("sample employees added", r.status === 303 && (await get(`${companyPath}/employees`)).text.includes("Chloé"));
const newEmp = { firstName: "Eve", lastName: "Nguyen", startDate: "2026-02-02", payType: "SALARY", payRate: "61000", bankInstitution: "002", bankTransit: "11111", bankAccount: "3141592" };
r = await submitForm(`${companyPath}/employees/new`, "Save employee", { ...newEmp, sin: "123 456 789" });
check("invalid SIN rejected", r.status === 200 && r.text.includes("SIN is not valid"));
r = await submitForm(`${companyPath}/employees/new`, "Save employee", { ...newEmp, sin: "130 692 544" });
const employees = await get(`${companyPath}/employees`);
check("employee added; SIN and bank masked in the list", r.status === 303 && employees.text.includes("Eve Nguyen") && !employees.text.includes("130692544") && !employees.text.includes("3141592"));

// 4b. A contractor paid by cheque, an edit, and a delete of someone added by mistake
r = await submitForm(`${companyPath}/employees/new`, "Save employee", { workerType: "CONTRACTOR", firstName: "Olivia", lastName: "Chen", startDate: "2026-01-05", payType: "FIXED", payRate: "850", paymentMethod: "CHEQUE", businessNumber: "812345678RT0001" });
check("contractor added without SIN or bank (cheque)", r.status === 303, r.location ?? String(r.status));
const eveId = /href="[^"]*\/employees\/([0-9a-f-]{36})"[^>]*>(?:(?!<\/a>)[\s\S])*Eve Nguyen/.exec((await get(`${companyPath}/employees`)).text)?.[1];
r = await submitForm(`${companyPath}/employees/${eveId}/edit`, "Save changes", { payRate: "63000" });
const eve = await get(`${companyPath}/employees/${eveId}`);
check("employee edited; SIN and bank kept", r.status === 303 && eve.text.includes("$63,000.00") && eve.text.includes("2-544") && eve.text.includes("1592"));
await submitForm(`${companyPath}/employees/new`, "Save employee", { firstName: "Typo", lastName: "Person", startDate: "2026-02-02", payType: "SALARY", payRate: "1000", sin: "193 456 787", paymentMethod: "CASH" });
const typoId = /href="[^"]*\/employees\/([0-9a-f-]{36})"[^>]*>(?:(?!<\/a>)[\s\S])*Typo Person/.exec((await get(`${companyPath}/employees`)).text)?.[1];
r = await submitForm(`${companyPath}/employees/${typoId}`, "Delete permanently");
check("someone never paid can be deleted", r.status === 303 && !(await get(`${companyPath}/employees?show=all`)).text.includes("Typo Person"));

// 5. Pay run: calculate (draft) → approve → simulate bank
r = await submitForm(`${companyPath}/payruns/new`, "Calculate", { payDate: "2026-12-24", periodStart: "2026-12-06", periodEnd: "2026-12-19" });
const runPath = r.location?.split("?")[0];
check("draft pay run calculated", r.status === 303 && /\/payruns\/[0-9a-f-]+$/.test(runPath ?? "") && (r.location ?? "").endsWith("?done=calculated"), r.location ?? String(r.status));
let run = await get(runPath);
check("draft shows all 5 employees and the contractor, and isn't paid", ["Ana Silva", "Ben Tremblay", "Chloé Martin", "Dev Patel", "Eve Nguyen", "Olivia Chen"].every((n) => run.text.includes(n)) && run.text.includes("Draft") && run.text.includes("Paid by you (cheque or cash)"));
r = await submitForm(runPath, "Approve payroll");
run = await get(runPath);
check("approved: employer debit pending", run.text.includes("Approved, waiting for funds") && run.text.includes("Debit from employer"));
r = await submitForm(runPath, "Fast-forward to payday");
run = await get(runPath);
const deposits = (run.text.match(/>Deposit to employee/g) ?? []).length; // rendered HTML only, not the hydration payload
check("paid: 5 deposits settled (contractor by cheque) and CRA remittance due Jan 15", run.text.includes(">Paid<") && deposits === 5 && run.text.includes("Jan 15, 2027"), `deposits=${deposits}`);

// 6. Paystub and reports
const stubHref = /href="([^"]*\/stubs\/[0-9a-f-]+)"/.exec(run.text)?.[1];
const stub = await get(stubHref);
const stubMissing = [">Pay statement<", "Year to date", "Tax data (TD1)", "Pay distribution", "Tax is worked out as if", "regular.federal.K2"].filter((x) => !stub.text.includes(x));
check("paystub shows earnings, deductions, net, plain-language explanation and CRA factors", stubMissing.length === 0, stubMissing.join(", "));
const benStub = /href="([^"]*\/stubs\/[0-9a-f-]+)"/g;
const stubLinks = [...run.text.matchAll(benStub)].map((x) => x[1]);
let vacationSeen = false;
for (const href of stubLinks) { const t = (await get(href)).text; if (t.includes("Ben Tremblay") && t.includes("Vacation pay (4%)")) vacationSeen = true; }
check("hourly employee gets 4% vacation pay on the payslip", vacationSeen);
const pdf = await fetch(BASE + stubHref + "/pdf", { headers: { cookie: cookie() } });
const pdfBytes = new Uint8Array(await pdf.arrayBuffer());
check("payslip downloads as a PDF", pdf.status === 200 && pdf.headers.get("content-type") === "application/pdf" && new TextDecoder().decode(pdfBytes.slice(0, 5)) === "%PDF-" && /attachment; filename="payslip-2026-12-24-/.test(pdf.headers.get("content-disposition") ?? ""), `${pdf.status} ${pdf.headers.get("content-type")}`);
const fr = await get(stubHref.replace("/en/", "/fr/"));
check("paystub in French", fr.text.includes("Relevé de paie") && fr.text.includes("Paie nette"));
const all = await get(`${runPath}/payslips`);
check("combined payslips: one per person, contractor gets a payment statement", (all.text.match(/>Pay statement</g) ?? []).length === 5 && (all.text.match(/>Payment statement</g) ?? []).length === 1 && all.text.includes("Eight hundred fifty and 00/100 dollars") && all.text.includes("212 Maple Street"));
const allPdf = await fetch(`${BASE}${runPath}/payslips/pdf`, { headers: { cookie: cookie() } });
const allBytes = Buffer.from(await allPdf.arrayBuffer());
const pages = (allBytes.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
check("all payslips download as one PDF, a page each", allPdf.status === 200 && allBytes.subarray(0, 5).toString() === "%PDF-" && pages === 6, `pages=${pages}`);
r = await submitForm(`/en/app/c/${companyPath.split("/").pop()}/employees/${eveId}`, "Delete permanently").catch(() => ({ status: 0 }));
check("someone who has been paid has no delete button", r.status === 0);
const hub = await get(`${companyPath}/reports`);
check("reports hub lists the seven reports", ["Pay period register", "Annual payroll register", "Employer cost summary", "Vacation pay owed", "Year-end T4 and T4A summary", "CRA remittances (PD7A)", "Contractor payments"].every((x) => hub.text.includes(x)) && hub.text.includes(`${companyPath}/reports/register`));
const register = await get(`${companyPath}/reports/register`);
check("pay period register defaults to the last paid run and lists everyone", register.status === 200 && register.text.includes("Dev Patel") && register.text.includes("Contractor") && register.text.includes("Employer CPP") && register.text.includes("Total cost") && register.text.includes("Dec 24, 2026"));
const ranged = await get(`${companyPath}/reports/register?mode=range&from=2026-12-01&to=2026-12-31`);
check("register over a date range lists the pay runs included", ranged.text.includes("Pay runs included") && ranged.text.includes("Dev Patel"));
const badRange = await get(`${companyPath}/reports/register?mode=range&from=2026-12-31&to=2026-12-01`);
check("register rejects a backwards date range", badRange.text.includes("Choose a start date on or before the end date.") && !badRange.text.includes("Download CSV"));
const csv = await fetch(`${BASE}${companyPath}/reports/register/download?mode=range&from=2026-12-01&to=2026-12-31&format=csv`, { headers: { cookie: cookie() } });
const csvText = await csv.text();
const csvLines = csvText.replace(/^\uFEFF/, "").split("\r\n");
check("register downloads as CSV with plain numbers", csv.status === 200 && (csv.headers.get("content-type") ?? "").startsWith("text/csv") && /filename="payroll-register-2026-12-01-to-2026-12-31\.csv"/.test(csv.headers.get("content-disposition") ?? "") && csvLines[0] === "By person" && csvLines[1].startsWith("Name,Type,Pays,Hours,Regular pay") && csvLines.some((l) => l.startsWith("Dev Patel,Employee,1,")) && /,\d+\.\d{2}(,|$)/.test(csvLines[2] ?? ""), csvLines.slice(0, 3).join(" | "));
const regPdf = await fetch(`${BASE}${companyPath}/reports/register/download?format=pdf`, { headers: { cookie: cookie() } });
const regPdfBytes = Buffer.from(await regPdf.arrayBuffer());
check("register downloads as PDF", regPdf.status === 200 && regPdf.headers.get("content-type") === "application/pdf" && regPdfBytes.subarray(0, 5).toString() === "%PDF-");
const remits = await get(`${companyPath}/reports/remittances?year=2026`);
check("PD7A report: December row with employees in last pay period", remits.text.includes("December 2026") && remits.text.includes("Employees in last pay period"));
const contractorsReport = await get(`${companyPath}/reports/contractors?year=2026`);
check("contractor payments report shows the business number", contractorsReport.text.includes("812345678RT0001"));
const annual = await get(`${companyPath}/reports/annual?year=2026`);
check("annual register lists employees only", annual.text.includes("Dev Patel") && !annual.text.includes("812345678RT0001"));
const cost = await get(`${companyPath}/reports/cost?year=2026`);
check("employer cost summary: by month and by person, with the employer's share", cost.status === 200 && ["By month", "December 2026", "By person", "Dev Patel", "Total cost of payroll", "on top of gross pay", "Employer Health Tax"].every((x) => cost.text.includes(x)));
const costCsv = (await (await fetch(`${BASE}${companyPath}/reports/cost/download?year=2026&format=csv`, { headers: { cookie: cookie() } })).text()).replace(/^\uFEFF/, "").split("\r\n");
const costTotal = costCsv.find((l) => l.startsWith("Total,"))?.split(",").pop();
const registerTotal = csvLines.find((l) => l.startsWith("Total,"))?.split(",").pop();
check("employer cost CSV: total cost matches the pay period register", costCsv[0] === "By month" && costCsv.some((l) => l.startsWith("2026-12,1,")) && !!costTotal && costTotal === registerTotal, `${costTotal} vs ${registerTotal}`);
const costPdf = await fetch(`${BASE}${companyPath}/reports/cost/download?year=2026&format=pdf`, { headers: { cookie: cookie() } });
check("employer cost summary downloads as PDF", costPdf.status === 200 && Buffer.from(await costPdf.arrayBuffer()).subarray(0, 5).toString() === "%PDF-");
const vac = await get(`${companyPath}/reports/vacation?year=2026`);
check("vacation pay owed report renders (nobody banks vacation pay here)", vac.status === 200 && ["Vacation pay owed at the end of 2026: $0.00", "Only employees whose vacation pay is banked appear", "No vacation pay is banked"].every((x) => vac.text.includes(x)));
const vacCsv = (await (await fetch(`${BASE}${companyPath}/reports/vacation/download?year=2026&format=csv`, { headers: { cookie: cookie() } })).text()).replace(/^\uFEFF/, "").split("\r\n");
check("vacation pay owed CSV has the columns and a zero total", vacCsv.some((l) => l.startsWith("Name,Status,Rate,Pays,Owed Jan 1,Banked,Paid out,Owed")) && vacCsv.some((l) => l === "Total,,,0,0.00,0.00,0.00,0.00"), vacCsv.slice(0, 12).join(" | "));
const vacPdf = await fetch(`${BASE}${companyPath}/reports/vacation/download?year=2026&format=pdf`, { headers: { cookie: cookie() } });
check("vacation pay owed downloads as PDF", vacPdf.status === 200 && Buffer.from(await vacPdf.arrayBuffer()).subarray(0, 5).toString() === "%PDF-");
const ye = await get(`${companyPath}/reports/yearend?year=2026`);
check("year-end report: T4 Summary, T4 slips and T4A for the contractor", ye.status === 200 && ["T4 Summary", "Employment income", "Total deductions reported", "T4 slips", "Dev Patel", "T4A slips", "812345678RT0001", "Fees for services"].every((x) => ye.text.includes(x)));
check("year-end report warns that box 45 (dental benefits) isn't set, with a link to settings", ye.text.includes("isn&#x27;t set. CRA needs it on every T4.") && ye.text.includes(`${companyPath}/settings#year-end`));
const yeCsv = await fetch(`${BASE}${companyPath}/reports/yearend/download?year=2026&format=csv`, { headers: { cookie: cookie() } });
const yeLines = (await yeCsv.text()).replace(/^\uFEFF/, "").split("\r\n");
const line80 = yeLines.find((l) => l.startsWith("80,"))?.split(",").pop();
const line82 = yeLines.find((l) => l.startsWith("82,"))?.split(",").pop();
check("year-end CSV: T4 Summary first, line 80 matches remittances (line 82)", yeCsv.status === 200 && yeLines[0] === "T4 Summary" && yeLines[1] === "Line,Description,Amount" && yeLines.some((l) => /^14,Employment income,\d+\.\d{2}$/.test(l)) && !!line80 && line80 === line82 && /filename="t4-t4a-2026\.csv"/.test(yeCsv.headers.get("content-disposition") ?? ""), `${line80} vs ${line82}`);
r = await submitForm(`${companyPath}/settings`, "Save dental benefits", { dentalBenefitsCode: "9" });
check("box 45 rejects a code that isn't 1-5", r.status === 200 && r.text.includes("Choose what dental coverage you offer"));
r = await submitForm(`${companyPath}/settings`, "Save dental benefits", { dentalBenefitsCode: "3" });
check("box 45 saved in payroll settings", r.status === 303 && r.location === `${companyPath}/settings?done=dental`, r.location ?? String(r.status));
const settingsPage = await get(`${companyPath}/settings`);
check("settings shows the chosen dental code", /value="3"[^>]*checked|checked[^>]*value="3"/.test(settingsPage.text));
const ye45 = await get(`${companyPath}/reports/yearend?year=2026`);
const ye45Csv = (await (await fetch(`${BASE}${companyPath}/reports/yearend/download?year=2026&format=csv`, { headers: { cookie: cookie() } })).text()).split("\r\n");
check("year-end report uses box 45 code 3 on every T4", !ye45.text.includes("isn&#x27;t set") && ye45.text.includes("code 3, employee, spouse and dependent children") && ye45Csv.some((l) => l.endsWith(",45 Dental")) && ye45Csv.filter((l) => /^[A-Z][a-z]+ [A-Z][a-z]+,•••/.test(l)).every((l) => l.endsWith(",3")));
const yePdf = await fetch(`${BASE}${companyPath}/reports/yearend/download?year=2026&format=pdf`, { headers: { cookie: cookie() } });
check("year-end report downloads as PDF", yePdf.status === 200 && Buffer.from(await yePdf.arrayBuffer()).subarray(0, 5).toString() === "%PDF-");
const frReport = await get(`${companyPath.replace("/en/", "/fr/")}/reports/register`);
check("register in French", frReport.text.includes("Registre de paie par période") && frReport.text.includes("Coût total"));
const pdfA = await fetch(`${BASE}${companyPath}/reports/remittances/download?year=2026&format=pdf`, { headers: { cookie: cookie() } });
const badFormat = await fetch(`${BASE}${companyPath}/reports/remittances/download?year=2026&format=xls`, { headers: { cookie: cookie() } });
const badReport = await fetch(`${BASE}${companyPath}/reports/nope/download?format=csv`, { headers: { cookie: cookie() } });
check("PD7A downloads as PDF; unknown formats and reports are not found", pdfA.status === 200 && badFormat.status === 404 && badReport.status === 404, `${pdfA.status} ${badFormat.status} ${badReport.status}`);

// 7. Demo company: 6 months of history and a dashboard with things to look at
r = await submitForm("/en/app", "Create demo company");
const demoPath = r.location?.split("?")[0];
const demo = await get(demoPath ?? "/");
check("demo company: dashboard with tiles, chart and attention items",
  r.status === 303 && demo.text.includes("Maple Street Bakery") && demo.text.includes("Next payday") &&
  demo.text.includes("Payroll cost by month") && demo.text.includes("Ben Tremblay") && demo.text.includes("bounced"), r.location ?? String(r.status));
const switcher = await get(`${demoPath}/employees`);
check("company switcher lists both companies and keeps the section", switcher.text.includes("Switch company") && switcher.text.includes(`href="${companyPath}/employees"`) && switcher.text.includes("Maple Bakery Inc."));
const demoRuns = await get(`${demoPath}/payruns`);
check("demo company has 14 pay runs (13 paid, 1 bounced)", (demoRuns.text.match(/>Paid</g) ?? []).length === 13 && demoRuns.text.includes(">Funding failed<"));

// 8. Another user can't see this company
jar.clear();
const other = `other-${randomUUID().slice(0, 8)}@example.test`;
await api("/api/auth/sign-up/email", { name: "Other", email: other, password });
await confirmEmail(other);
const blocked = await get(runPath);
check("another account gets not-found for this pay run", !blocked.text.includes("Dev Patel"));
const blockedPdf = await fetch(`${BASE}${runPath}/payslips/pdf`, { redirect: "manual", headers: { cookie: cookie() } });
const blockedBody = Buffer.from(await blockedPdf.arrayBuffer());
const blockedReport = await fetch(`${BASE}${companyPath}/reports/register/download?format=csv`, { redirect: "manual", headers: { cookie: cookie() } });
const blockedReportText = await blockedReport.text();
check("another account can't download reports", blockedReport.status !== 200 && !blockedReportText.includes("Dev Patel"), String(blockedReport.status));
check("another account can't download the payslips PDF", blockedPdf.status !== 200 && blockedBody.subarray(0, 5).toString() !== "%PDF-", String(blockedPdf.status));

// 9. Report downloads: owners and admins only. There's no invite screen yet, so the test gives the
// other account a role in the database the server uses (the same DATABASE_URL).
if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL (the server's database) to test company roles");
const pgc = new pg.Client({ connectionString: process.env.DATABASE_URL });
await pgc.connect();
const otherId = (await (await fetch(`${BASE}/api/auth/get-session`, { headers: { cookie: cookie() } })).json()).user.id;
const companyId = companyPath.split("/").pop();
const setRole = (role) => pgc.query(
  `INSERT INTO membership (id, "userId", "companyId", role) VALUES ($1, $2, $3, $4::"CompanyRole")
   ON CONFLICT ("userId", "companyId") DO UPDATE SET role = EXCLUDED.role`, [randomUUID(), otherId, companyId, role]);
const download = (fmt) => fetch(`${BASE}${companyPath}/reports/register/download?format=${fmt}`, { redirect: "manual", headers: { cookie: cookie() } });
for (const role of ["VIEWER", "APPROVER"]) {
  await setRole(role);
  const page = await get(`${companyPath}/reports/register`);
  check(`${role.toLowerCase()} sees reports on screen, without download buttons`, page.status === 200 && page.text.includes("Dev Patel") && page.text.includes("Only the company&#x27;s owners and admins can download reports.") && !page.text.includes("/reports/register/download"));
  const csv = await download("csv"), pdf = await download("pdf");
  const csvText = await csv.text();
  check(`${role.toLowerCase()} can't download reports (CSV or PDF)`, csv.status === 403 && pdf.status === 403 && csvText.includes("Ask one of them for a copy") && !csvText.includes("Dev Patel"), `${csv.status} ${pdf.status}`);
}
await setRole("ADMIN");
const adminPage = await get(`${companyPath}/reports/register`);
const adminCsv = await download("csv");
check("admin can download reports", adminPage.text.includes("/reports/register/download") && adminCsv.status === 200 && (await adminCsv.text()).includes("Dev Patel"), String(adminCsv.status));
await pgc.end();

console.log(results.join("\n"));
process.exit(results.some((l) => l.startsWith("FAIL")) ? 1 : 0);
