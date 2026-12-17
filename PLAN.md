# Payroll CRM for Canada: Product & Build Plan

_Drafted 2026-12-17, revised the same day after scope decisions. Reference products studied: Wagepoint, ADP Canada, Nethris, VPM (vtacpayroll.ca)._

### Decisions so far
| Question | Decision |
|---|---|
| Main customer | **Small businesses running their own payroll** (Wagepoint model) |
| Money movement | **The platform moves the money**: it debits the employer, pays employees by direct deposit, and pays CRA/RQ |
| Team | **Solo builder**, so scope and stack are kept lean (see §4 and §6) |
| Quebec | **After launch** (Phase 5). The engine is still designed for it from day one. |
| Stack | **Confirmed:** TypeScript, Next.js, PostgreSQL |
| Launch date | Not set; the plan gives a realistic solo estimate in §6 |

---

## 1. What we're building

A cloud payroll platform that Canadian small businesses (1 to 50 employees) run themselves. They add their employees, approve a pay run, and the platform takes care of the rest: it pulls the money, pays everyone, sends the source deductions to CRA, and produces T4s and ROEs.

The "CRM" part is the **internal back office** you use to run the business: sign-ups, onboarding status, funding and payment problems, support tickets and billing. Access for accountants and bookkeepers comes later as an add-on.

It has three kinds of user:

| Portal | Who | Main jobs |
|---|---|---|
| **Employer portal** (the main product) | Business owner or office manager | Company setup, employees, pay runs, approvals, reports, year-end |
| **Employee self-serve** (web, mobile later) | Employees and contractors | Paystubs, T4/RL-1, banking and address updates, TD1 forms, time off, timesheets |
| **Back office / CRM** (internal) | You (and support staff later) | Sign-up pipeline, onboarding and KYC review, funding status, failed payments, support, billing, tax-table releases |

**Positioning versus the reference products**
- Self-serve speed and simplicity like **Wagepoint** (enter data once, approve, pay).
- Full Quebec support (QPP, QPIP, RL-1, French) like **ADP** and **Nethris**.
- A managed-payroll option and a specialist assigned to each client like **VPM**.
- What sets us apart: a fully automatic, done-for-you flow for tiny businesses (we move the money and file everything), with clear, published pricing (most competitors only give quotes).

---

## 2. Feature list from the competitor review

What all four competitors offer (✅ = must-have for launch), and where we can go further.

### 2.1 Core payroll (✅ MVP)
- Pay frequencies: weekly, bi-weekly, semi-monthly, monthly.
- Pay types: salary, hourly, overtime, commission, bonus, vacation pay, stat holiday pay, retro pay, off-cycle and manual cheques.
- Deductions: CPP and CPP2, EI, QPP and QPIP (Quebec), federal and provincial income tax, RRSP, union dues, benefits premiums, garnishments and support orders.
- Taxable benefits: car allowance, group term life insurance, and others.
- Employer contributions: CPP/QPP match, EI at 1.4×, provincial health taxes (ON EHT, BC EHT, MB HE levy, NL HAPSET, QC HSF/CNESST/CNT/WSDRF), workers' comp (WSIB/WCB) premiums.
- **Payroll preview** before finalizing, with **two-step approval** (Nethris).
- **Payroll calendar** with processing deadlines, bank holidays and automatic date shifting (Wagepoint).
- Vacation accrual and vacation pay by province (4%, 6%, 8% based on length of service).
- Absence banks: vacation, sick and stat holidays (Nethris).

### 2.2 Moving the money (✅ MVP, done by the platform)
How one pay run's money flows:
```
Employer approves run (e.g. 4 business days before pay date)
  → Platform pulls  [net pay + source deductions + fees]  from the employer's bank by pre-authorized debit (PAD)
  → Funds land in a trust/settlement account held by a regulated payments partner
  → Once the debit has cleared, net pay goes to each employee by EFT (direct deposit) on pay day
  → Source deductions go to CRA (and RQ) by their due date
  → Platform fee is kept
```
- **PAD agreement** signed online by the employer during onboarding (Payments Canada Rule H1), with bank account verification (micro-deposits or instant bank login).
- **Funding lead time:** approval deadline set N business days before pay date. Optional: faster funding for trusted employers later.
- **Failed or returned debits (NSF):** hold the payout, alert the employer, retry, set a risk flag; back-office queue to handle it.
- **Failed deposits** (closed employee account): returned funds tracked and re-sent once banking is fixed.
- **Remittances:** platform pays CRA and RQ from the trust account, tracks confirmation numbers and stores proof of payment.
- **Ledger:** a double-entry ledger internal to the platform (every dollar in and out per employer, per run) that is reconciled every day against the partner's account statements.
- Employer KYC/KYB at sign-up: business number check, identity of the owner and signing authority.
- Paystub PDFs (bilingual EN/FR) emailed and available in the portal.

### 2.3 Government compliance (✅ MVP; this is the hard part)
- **CRA source deduction remittances**: track remitter type (quarterly, regular, accelerated threshold 1 or 2) and due dates. Produce the PD7A summary. **The platform pays CRA directly on the employer's behalf** (see §2.2).
- **Revenu Québec** remittances (TPZ-1015) for Quebec employers.
- **ROE** (Record of Employment): generate it and submit it electronically to Service Canada (ROE Web bulk XML).
- **Year-end**: T4, T4A, T4 Summary and RL-1, filed electronically (CRA T4 XML and RQ RL XML), with copies for employees in the portal.
- **TD1 / TP-1015.3**: federal, provincial and Quebec personal tax credit forms collected online.
- Tax tables kept up to date, versioned and effective-dated. CRA's **T4127 Payroll Deductions Formulas** are updated every January and July.
- 7-year record retention (CRA requirement; Nethris advertises it).

### 2.4 HR and time (after launch)
- Employee records, documents, digital onboarding and e-signature (Wagepoint "People", Nethris Evo, ADP HR).
- Time and attendance: timesheets, mobile clock-in, shift scheduling and labour cost tracking (all four offer this).
- Time-off requests with manager approval.
- Import from Excel or CSV and from time clocks (Nethris).

### 2.5 Accounting and integrations (after launch)
- GL journal entries posted automatically to **QuickBooks Online, Xero and Sage** (Wagepoint, Nethris).
- Group benefits and insurance carrier feeds (Nethris).
- An open REST API and webhooks.

### 2.6 Back office / CRM (internal, built in stages)
- **Self-serve sign-up** with a free trial, and a sign-up pipeline (Trial → Setup in progress → KYC approved → First payroll → Active → Churned).
- **Onboarding checklist the employer completes in the app:** CRA BN and RP account, WSIB/WCB number, bank account + PAD agreement, prior payroll history import (YTD balances), first pay date.
- **Ops dashboard:** pay runs due today, runs waiting on funding, failed debits/deposits, remittances due, reconciliation exceptions.
- Customer timeline, notes and support tickets (or plug in an off-the-shelf helpdesk at first to save build time).
- **Billing:** base fee per month plus a fee per employee paid, taken through the same debit as payroll (no separate card needed).
- Later: accountant/bookkeeper access with custom roles (useful as a referral channel).

### 2.7 Reports
- Payroll register, deductions, remittance, YTD, vacation liability, labour cost by department, workers' comp, audit log.
- Custom report builder (Nethris "Report Generator"), planned for later.

---

## 3. Canadian compliance rules the engine must handle

| Area | Rule / source | Notes |
|---|---|---|
| Income tax | CRA T4127 formulas (federal + 12 provinces/territories); Quebec TP-1015.F | Use the **formula method**, not lookup tables. Effective-dated rate tables. |
| CPP / CPP2 | YMPE, YAMPE, basic exemption prorated per pay period | Pro-rate for the month of 18th/70th birthday, and handle disability exemptions |
| QPP / QPIP | Revenu Québec | Quebec employees only, based on province of employment |
| EI | Max insurable earnings; Quebec's lower EI rate | Reduced employer rate (premium reduction program) set per employer |
| Health taxes | ON EHT, BC EHT, MB, NL, QC HSF | Annual exemption thresholds |
| Employment standards | Vacation %, stat holidays, overtime thresholds by province, plus federally regulated employers (Canada Labour Code) | Configuration table per jurisdiction |
| Filings | T4/T4A XML (CRA), RL-1 XML (RQ), ROE Web XML | Need a CRA/RQ software certification or registration step |
| Privacy | PIPEDA; **Quebec Law 25**; BC/AB PIPA | Store data in Canada (e.g. AWS ca-central-1), encrypt SIN and banking fields, consent logs, breach process |
| Language | Charter of the French Language (Quebec) | Full FR UI and FR documents are required to sell in Quebec |

**Accuracy validation:** every engine release must match the CRA **PDOC** (Payroll Deductions Online Calculator) on a regression suite of at least 500 scenarios covering every province, frequency, and edge case such as hitting the CPP max mid-year, bonuses and retro pay.

---

## 4. Proposed architecture

```
        ┌──────────── Next.js app (EN/FR, one codebase) ────────────┐
        │ Employer portal │ Employee portal │ Back office (/admin)  │
        │        server actions + route handlers (the API)          │
        └───────┬──────────────┬──────────────┬──────────────┬──────┘
                ▼              ▼              ▼              ▼
          Payroll engine   Money ledger   Filings (T4,   Payments partner
          (pure package)   (double-entry) ROE XML, PDFs)  adapter (PAD/EFT/
                                                         CRA remittance API)
                └──────────────┴──────┬───────┴──────────────┘
                                      ▼
              PostgreSQL (Canada) + object storage (stubs, XML, PAD agreements)
              Background jobs: pg-boss worker (funding checks, payouts,
              remittances, reconciliation, emails), with no Redis to run
```

**Stack recommendation (lean, for one person)**
- **Language:** TypeScript end to end, with `decimal.js` for all money (never floats).
- **App:** **one Next.js app** (App Router) + Tailwind, with Next's built-in `[lang]` routing and JSON dictionaries for EN/FR (no i18n library needed). No separate NestJS service: fewer moving parts for one developer. A REST API can be added later when integrations need it.
- **DB:** PostgreSQL + Prisma, with tenant isolation by `companyId` everywhere. Audit log and money ledger are append-only tables.
- **Jobs:** `pg-boss` (a queue that lives in Postgres) run by a small worker process.
- **Payroll engine:** a separate package (`packages/payroll-engine`) with no I/O. Inputs: employee, pay period, YTD, tax tables version. Output: a line-by-line calculation with explanations. This keeps it fully unit-testable against PDOC.
- **Auth:** **Better Auth** (open-source library) with its two-factor plugin. Users and sessions live in our own Canadian Postgres, so there's no third-party data residency question and no per-user fees.
- **Hosting:** a managed Canadian region, e.g. AWS `ca-central-1` via Render/Fly/Railway, or a Canadian-region managed Postgres (Neon, Supabase or RDS). Pick managed services everywhere to keep ops work small.
- **Payments rail:** a **regulated Canadian payments partner** with an API for PAD debits, EFT payouts and trust/settlement accounts, and ideally CRA remittance. Candidates to evaluate: VoPay, Rotessa (PAD), Peoples Trust / Peoples Payment Solutions, Plooto, or a bank's commercial CPA-005 program. Code only against a `PaymentsProvider` interface so the partner can be swapped.

**Repo layout (npm workspaces)**
```
payrollcrm/
  apps/web              # Next.js: employer, employee and /admin back office
  apps/worker           # pg-boss job runner
  packages/payroll-engine
  packages/tax-tables   # versioned JSON per jurisdiction per effective date
  packages/ledger       # double-entry money ledger + reconciliation
  packages/payments     # PaymentsProvider interface + partner adapter + sandbox fake
  packages/filings      # T4/RL-1/ROE XML, paystub PDFs
  packages/db           # Prisma schema
```

---

## 5. Core data model (first pass)

- **Company** (legal name, BN, CRA RP account, RQ ID, province(s), WCB account, remitter type, KYC status, risk tier, lifecycle stage)
- **Bank Account** + **PAD Agreement** (signed, timestamped, verified)
- **Note**, **Ticket** (back office)
- **User** ↔ **Role** (platform admin/support, employer owner, employer admin, approver, employee; accountant later)
- **Funding** (debit for a pay run: amount, status pending → cleared / returned), **Payout** (EFT to an employee: status, trace number, returned), **Remittance Payment** (to CRA/RQ: confirmation)
- **Ledger Account / Ledger Entry** (double-entry, every movement balanced), **Reconciliation Run**
- **Employee**: SIN (encrypted), DOB, province of employment, TD1 claim amounts, CPP/EI exemptions, banking, pay rate history, departments
- **Pay Schedule**, then **Pay Run** (draft → previewed → approved → funded → paid → posted) with **Pay Stub** and **Pay Stub Lines** (earning, deduction, employer contribution)
- **Earning Code / Deduction Code / Benefit Code** (taxability flags for CPP, EI, income tax, QPP, QPIP)
- **YTD Accumulator** per employee per year
- **Remittance** (period, amount, due date, status), **Filing** (T4, RL-1, ROE: XML, submission ID, status)
- **Tax Table Version** (jurisdiction, effective date, parameters)
- **Audit Event** (who, what, before/after)

---

## 6. Phased roadmap (solo pace)

Estimates assume one full-time developer using AI-assisted coding. **Realistic time to the first paying customer is about 8–11 months.** Most of that is not code: it's the payments partner, legal setup and CRA registrations, so start those in week 1 and run them in parallel.

### Phase 0: Foundations + start the paperwork (3–4 weeks): code side ✅ done 2026-12-17
- ✅ Repo (npm workspaces), CI (GitHub Actions: typecheck, lint, tests, build, e2e smoke test).
- ✅ Auth with **required** TOTP 2FA, 12-hour sessions, database-backed rate limiting.
- ✅ Tenant isolation (`tenantDb` + `requireMembership`), append-only audit log (DB trigger), AES-256-GCM field encryption for SIN/bank numbers.
- ✅ EN/FR routing with browser-language detection; company onboarding (Quebec disabled for now).
- ✅ `Money` type (exact decimals, CRA rounding), `PaymentsProvider` interface + fake provider, pg-boss worker.
- ⏳ Canadian hosting: pick a provider and deploy (needs your accounts).
- **Start business-side work now (it's the slowest part):** incorporate, talk to a fintech lawyer about MSB status, shortlist and apply to payments partners, request CRA/ROE Web access. See §8.
- Research: CRA T4127 (current edition), PDOC test cases, T4 XML schema, ROE Web XML spec, the chosen partner's API docs.

### Phase 1: Payroll engine (6–8 weeks): 🟡 in progress
- ✅ **Ontario + federal, 2026 and 2027** (rates chosen by pay date), weekly / biweekly / semi-monthly / monthly (incl. 27 and 53 pay years).
- ✅ CPP, CPP2, EI with year-to-date maximums, CPP months (PM), exemptions; TD1 claims, claim codes, additional tax, RRSP/RPP, union dues; bonuses and other non-periodic pay (CRA "TB" method).
- ✅ Checked against CRA data:
  - all 16,992 CPP and 5,686 EI ranges in CRA's 2026 tables match exactly;
  - every biweekly and monthly tax table value (up to the YMPE) is within 10¢; Ontario matches exactly 98–99% of the time at the tables' 5¢ rounding;
  - CRA's T4127 worked bonus example matches to the cent.
- ⏸ **PDOC verification: deferred until before the first real payroll** (not needed for the proof of concept). 10 cases are ready in `packages/payroll-engine/test/fixtures/pdoc/cases.json`; once PDOC's results are entered, the test requires a match to the cent.
- Next: the other 11 provinces and territories, vacation pay and stat holiday pay rules, commission employees.
- Rate tables live in `packages/payroll-engine/src/rates/<year>.ts` (one file per year, copied from CRA's T4127 Chapter 8), not in a separate package.

### Phase 2: Product MVP with a fake money rail (8–10 weeks)
> 🟡 **Ontario-only demo done (Dec 2026):** company payroll settings + PAD consent, employees (salary/hourly, encrypted SIN and banking, TD1 amounts), pay runs (draft → approve → simulated funding → payouts → CRA remittance, NSF and returned-deposit cases), EN/FR paystubs with YTD and CRA factors, payroll register and remittance report. Not yet: double-entry ledger, employee portal, YTD import, back office.
> 🟡 **Client-demo UI pass (Dec 2026):** app shell (sidebar, header, EN/FR switch that keeps the page), one-click demo company with 6 months of history, dashboard (key numbers, cost chart, coming up, needs attention), guided pay run (Hours → Review → Approve → Paid, confirmation dialog, progress timeline, demo fast-forward), plain-language paystub explanation, success messages, loading placeholders, friendly Quebec message. Next (Phase B of the UI plan): employee profiles and search, report charts and CSV export, notifications, mobile layouts, native-speaker French review.
- Company setup wizard, employees, TD1 online, YTD import.
- Pay run flow: draft → preview → approve → paystubs.
- Double-entry ledger + `PaymentsProvider` interface with a **sandbox/fake adapter**, so the whole money flow (funding, payouts, remittances, NSF, returns) is built and tested before the partner is live.
- Employee portal: paystubs, profile, banking.
- Reports: register, remittance, YTD.
- Back office v1: company list and lifecycle, ops dashboard, failed-payment queue.

### Phase 3: Real money + go-live (6–8 weeks, depends on the partner)
- Partner adapter: PAD debits, bank verification, EFT payouts, CRA remittance, webhooks, daily reconciliation.
- KYC/KYB onboarding, risk limits per company (cap on payroll size until there's history).
- Billing taken through the payroll debit.
- **Beta:** 3–5 friendly small businesses run payroll alongside their current provider for 2 cycles, then switch over.
- **Launch criteria:** PDOC verification cases entered and matching to the cent; reconciliation clean for 30 days; runbooks for NSF, failed deposits and late remittances.

### Phase 4: Year-end + ROE (4–6 weeks; must be ready before the first January after launch)
- T4/T4A + Summary XML filing, employee copies, ROE Web XML.
- Note: aim to launch **outside Dec–Feb** so year-end isn't the first thing new customers go through.

### Phase 5: After launch (ongoing, by customer demand)
- Quebec (QPP, QPIP, Quebec tax, RL-1, Revenu Québec remittances, full French).
- Time tracking and time-off, HR records and onboarding, mobile app.
- QuickBooks Online / Xero journal entries, accountant access.
- Garnishments, WCB reports, custom reports, public API.
- SOC 2, penetration test.

**What to deliberately leave out as a solo builder:** a native mobile app (a responsive web app is enough for the first year), a custom helpdesk (use an off-the-shelf one), custom auth, and microservices.

---

## 7. Non-functional requirements
- **Security:** field-level encryption for SIN and bank numbers, MFA, least-privilege roles, full audit trail, a 7-year retention policy, encrypted backups held in Canada.
- **Accuracy:** money math in decimals with rounding to the cent per CRA rules. Never edit a finalized pay run; corrections go through reversal or adjustment runs.
- **Reliability:** idempotent pay run jobs and safe retries for EFT/filing submission.
- **Accessibility:** WCAG 2.1 AA (AODA in Ontario).
- **Bilingual:** every document, email and screen in EN and FR.

---

## 8. Business-side items (outside the code)
- **CRA:** register as an electronic filing transmitter (Web Access Code / XML internet filing) and test T4 XML in CRA's validation environment.
- **Revenu Québec:** software authorization for RL slips (certification needed each year).
- **Service Canada:** ROE Web bulk-transfer access.
- **Payments partner (on the critical path).** Expect underwriting, a review of your business, and possibly a reserve or deposit. Ask partners specifically:
  - Do they hold the funds in trust, so they are the regulated party?
  - Do they support PAD + EFT payouts + CRA remittance by API?
  - What are the settlement times, NSF handling and per-transaction fees?
  - Do they have a sandbox?
- **Regulation of moving money (get legal advice before building Phase 3).**
  - Moving funds for others may make you a **money services business (MSB)**. That would mean FINTRAC registration and an AML/compliance program.
  - Since 2025, the **Retail Payment Activities Act** may also require registration with the **Bank of Canada** (operational risk and safeguarding of funds).
  - Quebec has its own MSB licensing.
  - The usual approach for a solo founder is to have the partner hold and move the funds, which reduces (but may not remove) your own obligations. A lawyer has to confirm which apply.
- Business bank account, incorporation, and **E&O / cyber insurance** (payroll errors and fraud are real risks).
- Legal: Terms of Service, PAD agreement wording, data processing agreement, privacy policy (PIPEDA + Law 25).
- Pricing (proposal): base monthly fee plus a fee per employee paid, T4/ROE included, published on the website. Free 30-day trial or the first 3 months free (matching ADP/VPM offers).

---

## 9. Risks
| Risk | Mitigation |
|---|---|
| Tax calculation errors | PDOC regression suite, versioned tax tables, preview + approval, parallel-run pilots |
| Twice-yearly rule changes (Jan/Jul) | Tax tables as data, not code; a release checklist tied to the T4127 publication |
| Payment rail and funds-handling regulation | A regulated partner holds the funds; legal review early; the `PaymentsProvider` interface means a partner swap isn't a rewrite |
| Employer debit bounces after employees were paid (credit loss) | Pay out only after the debit clears; risk limits for new companies; pull funds early |
| Fraud (fake companies, account takeover changing bank details) | KYC/KYB, MFA, notifications when banking details change, a cooling-off period before paying to new bank accounts |
| Ledger mismatches | Double-entry ledger, daily automatic reconciliation, alerts on any difference |
| Solo-founder bus factor and burnout | Managed services, small scope, written runbooks, a strict "not now" list |
| Quebec complexity | Quebec after launch, but design the engine for it from day one |
| Security breach (SIN, banking) | Encryption, Canadian hosting, pen tests, SOC 2 roadmap |

---

## 10. Immediate next steps
1. **This week (business side):** book a fintech lawyer about MSB and Bank of Canada payment registration, and contact 2–3 payments partners for sandbox access.
2. **Code:** finish Phase 1: the other provinces, vacation/stat holiday pay. (PDOC verification is a pre-launch task, not needed for the proof of concept.)
3. A click-through prototype of the employer pay run flow, to show partners and beta customers.

### Still open
1. **Target launch date**, and are you full-time on this?
2. **Hosting provider** for the Canadian region (needs your account).
