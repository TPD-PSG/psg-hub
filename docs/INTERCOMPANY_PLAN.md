# Inter-company charges (PSG ↔ TWS): build plan

Toby's plan: https://claude.ai/artifact/PjZcKgR2tAtUAMayg7Yeec (mock-ups: https://claude.ai/artifact/3qnDWSQf3grq2gHS6MFK9t).

A new **Inter-company** tab in Finance (Money group) for charges between Production Solutions Group and
The Workshop Stoke. The Hub drafts each month from set rules, adds bills as they come in, gets one
director from each company to approve, then hands it to finance to raise one invoice each way in each
company's Sage and net them off. The Hub doesn't post to Sage; it records when finance has invoiced and
when the net is paid.

**Since 15 Dec 2026 (Apps development stage 7):** a second pair, PSG ↔ Ticketnest Ltd, works the same way with its
own months, approvers, statement and Sage numbers, plus a "Build weeks" rule that charges an app's planned dev-schedule
weeks at a weekly rate. See docs/APPS_DEV.md, stage 7.

## Answers (11 Dec 2026)

- **Bills**: both feeds. PSG's supplier bills filed in the Hub (Finance › Purchase) are matched by
  supplier; and finance can upload a CSV exported from Sage for bills that only went into Sage.
- **Shared staff cost**: typed into the rule (monthly salary + NI + pension), changed when pay changes.
- **VAT**: 20% on inter-company charges (a rate on each rule, defaulting to 20%).
- **Who**: named approvers for PSG and for TWS on the rules page (any one of a company's approvers
  approves for it), and a named finance person who gets the task.
- **Pay-by days**: not decided; 30 days after both approve, changeable on the rules page.
- **Real % splits, amounts and Sage nominal codes**: typed in by finance/Toby on the rules page.
- **Marketing**: TWS's share of the team and tools defaults to 30%; every rule has a direction, so TWS
  can charge PSG for marketing too if that's ever needed.

## Stages

| # | Stage | What | Commit |
|---|-------|------|--------|
| 1 | Rules | Finance › Inter-company › Rules: shared people, fixed amounts, bills by supplier and %, marketing, pay-by days, VAT, Sage codes, approvers, finance person; every change dated | 37fe9e12 (pushed) |
| 2 | Monthly draft | Daily job drafts the month on the 1st; lines both ways, totals, net; one-off lines; lines link to their source | 21d87d05 (pushed) |
| 3 | Sage and Marketing feeds | PSG bills from Hub purchase invoices + Sage CSV upload, matched by supplier; TWS ad spend from Marketing | 39ab193f (pushed) |
| 4 | Approval | One approver per company (named on Rules; a different person each side); any change after one approval takes it off; both = approved and locked, net due pay-by days later; statement PDF; history of every step; on the Approvals page; approvers without Finance use /intercompany | cbe1890c (pushed) |
| 5 | Send to finance | Unlocks after both approve (finance or an approver presses it); task + notification for the finance person with the breakdown and a link to the month and statement; Invoiced with the numbers the month needs (sales + purchase each way, contra if both ways); Net paid (or Settled) closes the task; Late flag + finance told once by the daily job; every step in the history | 1e5d3866 (pushed) |
| 6 | Past months | Inter-company › Past months (and on /intercompany for approvers): every month newest first with totals each way, net, status + late, approvals, invoice numbers; Open goes to the month (lines, steps, history); Statement saves its PDF | 822d8cca (pushed) |

## Before first use (on the live Hub)

On Finance › Inter-company › Rules (admin):
1. Check PSG and TWS are matched to the right companies (the Hub guesses from the company names). The statement uses their details: legal name, address, company and VAT numbers, logo.
2. Name the approvers for each company, and the finance person who gets the task.
3. Check the pay-by days (30 unless changed).
4. Add the rules: shared people, management time, rent and fixed amounts, bills by supplier and %, and marketing.

The Hub then drafts each month on the 1st.
