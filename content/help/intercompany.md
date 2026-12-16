---
title: Inter-company charges
summary: What PSG charges The Workshop Stoke and Ticketnest Ltd, and what they charge PSG, each month, from set rules
section: Money
order: 6
paths: /finance, /intercompany
---
## What it's for

Production Solutions Group and The Workshop Stoke share people, a building, bills and marketing. **Finance › Reports & Sage › Inter-company** works out what each charges the other each month, so finance can raise one invoice each way in each company's Sage and net them off. Only the difference is paid. The Hub doesn't post to Sage itself.

**Two pairs of companies.** PSG also charges Ticketnest Ltd for building its app. The buttons at the top, **PSG ↔ TWS** and **PSG ↔ Ticketnest**, switch between the two pairs. Each pair has its own months, approvers, statements and Sage invoices, and everything below works the same way for both. The Rules page shows the rules for both pairs together.

Anyone with Finance can see it. Finance staff who aren't view-only can change the rules. The named approvers can open the month at **Inter-company charges** (from their **Approvals** list) even without Finance.

## Each month

**Inter-company › Month** shows one month at a time (pick another from the **Month** list):

- what **PSG charges TWS** and what **TWS charges PSG**, line by line, with VAT
- the **net**: who owes whom once the two invoices are set against each other. Only this amount moves between the bank accounts.
- **What finance raises in Sage**: the sales and purchase invoice in each company's Sage, and the contra

The Hub drafts each month on the 1st from the rules (once there are some). If a month isn't drafted yet, **Draft from the rules** makes it now. Each line says where it came from: a rule, a bill, a Sage upload, Marketing, or a one-off.

- **+ One-off charge** adds a charge just for that month. Say who charges, the amount before VAT and a note saying why. The note is required.
- **Remove** takes a one-off off the month. A line from a rule changes with the rule.
- **Redraft from the rules** puts the rule lines back as the rules now say, for example after you've changed a rule. One-offs and bills stay.

## Bills and ad spend

The Hub adds these to this month's draft by itself, each time the month is opened (and every morning):

- **Bills filed in the Hub**: PSG's supplier bills under Finance › Purchase (and bills with no company set, unless the box on the Rules page is unticked) that match a **Bill split by %** or **Marketing tools** rule. The other company's share goes on straight away. Bills dated from the start of last month on are picked up, each bill only once.
- **Ad spend**: for each **Ads** rule, the brand's whole ad spend last month from the Marketing section, at cost. While the month is a draft it keeps up to date with the latest figures.

For bills that only went into Sage, choose **Upload bills from Sage** on the month and pick a CSV exported from Sage 50 (for example the audit trail or a supplier activity report). It needs a net amount column and a supplier column (account reference or name). Only purchase invoices and credits are read; credits count as minus. Rows are matched to the bill rules by supplier name or Sage account code. The Hub tells you what went on, what was already on a month (same reference) and which rows matched no rule. Uploading the same file twice adds nothing.

To leave a bill or ad spend out, choose **Remove**. It stays on the month crossed out, isn't counted, and isn't added again. **Put back** puts it back.

## Approving the month

One director from each company in the pair approves the month. They're named on the Rules page (**Who approves**). Their **Approvals** list shows each month waiting for them.

- Open the month, check the lines and the net, and choose **Approve for PSG** (or **for TWS**). One person can't approve for both companies.
- **Any change after one approval takes it off**: a one-off, a removed line, a redraft, or a new bill coming in. The history says so, and it needs approving again.
- Until the other company approves, the person who approved can **Take back** their approval.
- When **both** have approved, the month is **approved and locked**: nothing on it can change. The net is due the pay-by days later (30 unless changed on the Rules page).

**Preview statement** (or **Statement PDF** once approved) makes the statement: both companies' details, each way's lines with VAT, the totals, the net and who pays whom, and who approved it. Before both approve it says DRAFT.

## Finance: invoicing and paying

Once both have approved, finance or an approver chooses **Send to finance**. The finance person named on the Rules page gets a task (and a notification) with the breakdown, what to raise in each Sage, the net and its due date, and a link to the month and its statement.

- **Tick invoiced…**: type the numbers of what was raised. That's PSG's sales invoice to TWS and TWS's matching purchase invoice, TWS's sales invoice to PSG and PSG's matching purchase invoice, and the contra. Only the ones the month needs are asked for (no invoice for a way with no charges). **Change invoice numbers** corrects them until it's paid.
- **Tick net paid…** (or **Tick settled…** when the two cancel out): add a note such as the bank reference if you like. This closes the finance task and finishes the month.
- A month still unpaid after its due date shows **Late**, and the finance person is told once.

Only Finance (not view-only) ticks invoiced and paid. The statement PDF shows the invoice numbers once they're in.

Every step, from drafted to paid, is in the month's **History**, dated, with who did it.

## Past months

**Inter-company › Past months** lists every month, newest first: what each company charged the other, the net and who paid whom, its status (Draft, Approved, With finance, Invoiced, Paid, and Late if it's overdue), who approved it for each company, and the invoice numbers.

- **Open** shows the month with its lines, steps and history.
- **Statement** saves that month's statement PDF.

The approvers see the same list on their **Inter-company charges** page.

## The rules

Open **Inter-company › Rules**. Each rule says which pair it's for (**Between PSG and** The Workshop Stoke or Ticketnest Ltd), who charges (PSG charges the other company, or the other way round) and how the amount is worked out:

- **Shared person**: the person's monthly cost (salary, NI and pension) and the % charged to the other company. The company that employs them does the charging. Change the cost when their pay changes.
- **Directors' management time**: an agreed amount a month.
- **Fixed amount** (rent, for example) and **Storage**: the same amount every month.
- **Bill split by %**: pick the supplier, or type the name its bills come under, and the % the other company pays. Use one for electricity, water, insurance, internet and phones.
- **Build weeks** (under **App build time**): for an app PSG builds for another company, such as Ticketnest. Pick the app and a **Weekly rate**. Each week the Apps dev schedule shows as planned (solid) for that app is one build week, charged to the company that owns the app. Pencilled weeks don't count. Until the weekly rate is filled in, nothing is charged.
- **Marketing**: **Ads** charge what was actually spent for a brand in the Marketing section. **Marketing person** and **Marketing tools** are a % split (30% to TWS unless you change it).

Each rule also has a VAT rate (20% unless you change it) and the Sage nominal codes: the sales code in the charging company's Sage and the purchase code in the paying company's.

A change to a rule applies from the next month drafted. Months already approved never change. Every change is listed under **Changes** with the date and who made it. Removing a rule keeps it for months already drafted.

## How it runs

An admin sets the box on the right:

- which Hub companies are PSG, TWS and Ticketnest Ltd
- the **approvers** for each company (any one of them approves for that company)
- the **finance person** who gets the task to raise the invoices
- **pay by**: how many days after both approve the net must be paid (30 unless changed)
- whether supplier bills with no company set count as PSG's
