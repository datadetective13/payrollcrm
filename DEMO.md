# Client demo guide

A 10-minute walkthrough for a small-business owner, run on your own laptop.

## The day before

1. Build and start the fast (production) version. It's quicker than `npm run dev`:
   ```bash
   npm run build -w @payroll/web
   npm run start -w @payroll/web     # http://localhost:3000
   ```
2. Sign in (set up two-factor on your phone if you haven't). You stay signed in for days.
3. On the companies page, click **Create demo company**. This creates *Maple Street Bakery* with
   8 employees and 6 months of payroll. Dates are worked out from the day you click, so
   create it on the day of the demo, or the day before.
4. Click through every screen once so nothing is slow the first time.

## On the day

- Close other tabs, zoom the browser to 110–125% so the client can read it.
- Have the bakery's **Overview** open before they arrive.
- To show French, use the **Français** link at the top: it stays on the same page.

## The script

| # | Screen | What to say |
|---|---|---|
| 1 | **Overview** | "This is what you see when you log in: when payday is, what last payroll cost, what you owe the CRA and when." Hover a bar in the chart. |
| 2 | **Needs attention** | "If something goes wrong, it shows up here. Ben's deposit came back because his account was closed; a payroll in the fall bounced and was re-run the same day." |
| 3 | **Employees** | "Your team. SINs and bank accounts are encrypted; we only ever show the last digits." |
| 4 | **Run payroll** | "Payday is filled in for you. Change Ben's hours, give someone a bonus." Click **Calculate**. |
| 5 | **Review** | "Here's exactly what happens: this much goes to your team, this much to the CRA, this is the total we take from your account." |
| 6 | **Approve payroll** | Read out the confirmation box, then approve. |
| 7 | **Fast-forward to payday** | "Normally the bank takes a day or two; this skips ahead." Point at the progress list turning green. |
| 8 | **Paystub** | Open one. Show **How this was calculated** in plain English, then switch to French. Mention **Print**. |
| 9 | **Reports** | "Everything your accountant needs: payroll by employee and what's owed to the CRA each month." |

## If they ask

- **"Is the tax right?"** It uses the CRA's official formulas; CPP and EI match the CRA's tables to the cent across every bracket. A final check against the CRA's online calculator is planned before launch.
- **"Does the money really move?"** Not in this demo: the bank is simulated. Real payments come with a payments partner before launch.
- **"Quebec?"** Coming after launch. Ontario first.
- **"What does it cost?"** (Your answer.)

## If something goes wrong

- A page looks stale: refresh.
- You approved by mistake: it's a demo, just create another pay run.
- Start over: create another demo company (each one is separate).
