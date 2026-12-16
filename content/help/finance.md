---
title: Finance
summary: Sales and supplier invoices, payment runs, the bank, cash flow, projections and Sage
section: Money
order: 1
paths: /finance
---
## Who can use Finance

Finance is open to admins and to staff whose account has the **Finance** module. The line under the page title shows what is outstanding from clients, what we owe suppliers, unpaid expenses and how many invoices are overdue.

Finance opens on **Summary**: what clients owe us (and how much is overdue), supplier invoices due to pay in the next 7 days, Wise payments waiting to be matched, and the last quarter's VAT with its due date. Under them, **Waiting** lists everything that needs doing, each with a button to the tab where it's done. Press a figure to go to its tab.

The tabs are in six groups, by which way the money goes:

- **Summary:** **Summary** and **To-do** (invoices to raise).
- **Money in:** **Sales invoices**, **Rentals & Crew**, **Production Management**, **Expense recharges**, **TWS**, **Repeating**, **Money owed** and **Aged debtors**.
- **Money out:** **Supplier invoices**, **Emailed in**, **Crew self-bills**, **Payment runs** and **Aged creditors**.
- **Spending:** **Purchase orders**, **Expenses** and **Production expenses**. Expenses has its own guide: [Expenses](/help/expenses), and so do [Purchase orders](/help/purchase-orders).
- **Reconciliation** (checking one record against another): **Bank (Wise)**, **Supplier statements**, **Payments from Sage** and **Match to budgets**.
- **Reports & Sage:** **Cash flow**, **Projections** (admins and anyone with the Projections tick), **VAT summary**, **App revenue**, **Inter-company** and **Sage 50 export**. Inter-company has its own guide: [Inter-company charges](/help/intercompany).

Staff on **View only** Finance can look and download, but not change anything (they can still add their own expenses).

A small amber number on **To-do**, **Emailed in**, **Payment runs** and **Bank (Wise)** shows how many are waiting there.

Sales invoices with no payment terms are **due on receipt**. To give a client longer, set **Payment terms (days)** on the client.

## Approval limits and paying safely

An admin sets these in **Admin › Hub Settings › Approval limits**.

- **Can pay alone:** they approve anything, including invoices they typed in and payment runs they made. Their own changes to bank details count as checked.
- **Everyone else with Finance** approves up to their own limit in pounds, and never something they typed in or made. If an invoice or run is over their limit, their approval counts as an OK, and it waits for someone whose limit covers it (they're told). With no limit set, they can't approve.
- **Budget owners** (PMs and show teams) can say "we got this" on their own invoices up to the budget-owner amount set there.
- **Payment runs** need approving before the Wise file can be made or the run marked paid. Changing what a run pays, or when, takes its approval off. Once a run is paid, the Wise file can't be made again, so nobody gets paid twice.
- **New or changed bank details** are left out of the Wise file until someone has rung the supplier, on a number you already had, and pressed **Mark as checked by phone**. That has to be someone other than whoever typed them in. Crew get an email when their bank details change.
- **Changing an approved invoice's amount or supplier** sends it back for approval, and any draft run it's on needs approving again.
- **Our bank details on invoices** (Invoice settings) can only be changed by an admin. Every change is kept and all admins are told.
- **Remittances** only go to an email address we already have for the supplier, or another address at the same company.
- **Crew VAT:** when a crew member says they're VAT registered, their self-bills have no VAT until Finance checks the number with HMRC and presses **confirm** under Crew › Rates › Self-billing.

## Getting the figures right

- **Every payment is recorded once.** Two clicks at once on Record payment, Write off, Refund, Mark paid or Match (or a click while the hourly Wise check runs) record it once; the second gets "Someone else has just changed this", so refresh and look.
- **A payment run and Wise agree.** A Wise payment for a run's part payment is ticked off against that payment, not recorded again. Taking a payment off an invoice puts its Wise line back on the list to match again.
- **Closed books apply everywhere:** payments, Money owed, payment runs and expenses dated in the closed period are admins only. An expense that's gone to Sage can't be deleted: reject it, and put it right in Sage.
- **One credit per invoice:** if two credit notes are raised at once, only the one that fits what's left can be numbered.
- **Bank dates are London dates:** a card payment just after midnight in summer is dated that day, not the day before.
- **Sage gets VAT per rate:** an invoice with 20%, 5%, zero-rated and exempt lines goes to Sage as one row each, with its own tax code (T1, T5, T0, T2), and a rounding penny never lands on a zero-rated row.

## Sales and supplier invoices

1. Open **Sales invoices** or **Supplier invoices** and choose **+ Sales Invoice** or **+ Purchase Invoice**.
2. Fill in the client or supplier, a description, and the net and VAT amounts. Reference, production, issue date, due date and notes are optional.
3. Choose **Add Invoice**.

Sales invoices move through **Draft**, **Sent**, **Overdue** and **Paid**. Supplier invoices move through **Received**, **Overdue** and **Paid**. Either can be **Void**. Use the status buttons above the list to filter. A due date that has passed on an unpaid invoice shows in red.

Click an invoice to open its panel:

- **A new sales invoice starts as a draft**, with no number. Check it, then **Send to client** (it gets the next number as it goes) or **Give it a number** for one you'll post or send yourself. Once it has a number it can't be deleted, only voided, and every change is kept in its history.
- **+ Record a payment** records money in (or out), with the date and how it was paid. **Mark paid** pays off whatever is left.
- **+ Raise a credit note** credits all of it, or the amount you type.
- **Void** keeps the invoice for the record but stops it counting in totals, what's owed and Sage. It asks why, and can't be undone. A draft can simply be deleted.
- **PDF** opens the sales invoice as the client sees it.

A client's page shows what they owe, what's overdue and what they've paid, with a **Statement** button. See [Clients](/help/clients).

## Ticking several invoices

Tick invoices in **Sales invoices** or **Supplier invoices** and a bar shows how many are ticked and their total. From it:

- **Mark paid**: pick the date they were paid.
- **Give numbers** (sales): turns the ticked drafts into real invoices, oldest first, without emailing them. Any that can't be numbered are listed with the reason.
- **Send…** (sales): emails them. See **Emailing sales invoices** below.
- **Approve** (supplier invoices): approves them as Finance, without asking their budget owners.
- **Put on a payment run** (supplier invoices): pick the pay day and press **Make the run**. See **Payment runs** below.
- **Download ticked** saves them as a spreadsheet.

## Changing an invoice after it's gone out

You can still change an invoice after it's been emailed or sent to Sage. If you change its money, date, client or Sage codes, the Hub first asks **why**, and the reason goes in its history. A note or description change doesn't ask.

- **Sage:** Sage 50 can only take new entries, so the next Sage export carries the correction: the difference, marked **ADJ** (an invoice for more, or a credit for less), or, if the client or date changed, the old one reversed and the new one put in. Voiding an invoice that's in Sage reverses it in full, marked **VOID**. The Sage page shows the corrections waiting to go.
- **The client:** an emailed invoice shows **Changed** in the Emailed column. Press **Send again** so they have the new one.
- **Payments in Sage:** taking one off asks why and puts it on the Sage page's **Fix by hand in Sage** list, as Sage's import can't take a payment back. Remove it in Sage, then press **Done in Sage**.

**Closed books:** on the Sage 50 export page an admin can close the books up to a date (say the end of the last VAT quarter). After that, only admins can change, void or take payments off anything dated on or before it, and they give a reason. Finance staff see a message saying so.

## Invoices in euros or dollars

On a sales invoice, pick **Currency** (pounds, euros or dollars) and put in the rate (how many euros or dollars to £1). Type the prices in that currency. The Hub keeps the invoice in pounds at that rate, so totals, money owed, the VAT summary and the Sage export all stay in pounds. The client's PDF shows the euro or dollar figures, with a line giving the rate and the VAT in sterling, as HMRC asks. Record payments in pounds, as they arrive; if the exchange rate has moved, a small difference may be left, which you can write off or record. Check the bank details on the invoice suit a payment in that currency (an IBAN for euros).

## Repeating invoices

**Money in › Repeating** holds invoices that go out on a schedule, like monthly storage. Add one with **+ Repeating invoice**: the client, a description, how often (every week, month, 3 months or year), the date the next one is made, an optional last date, and the lines. On each date the Hub makes the draft in **Sales** (due on the client's payment terms) and tells Finance, who check, number and send it as usual. If the Hub missed a date it catches up. A monthly one keeps its day: one started on the 31st is made on 28 February, then on 31 March again. **Make one now** makes an extra draft today without moving the schedule; **Pause** stops it until you start it again. Deleting one keeps the invoices it made.

On **Cash flow**, each one still to be made shows under **Repeating invoices** (with VAT, expected on the client's payment terms), and its draft counts while it waits to be sent. Paused ones aren't counted.

## Money owed and chasing

**Money in › Money owed** lists every sent sales invoice and invoiced PM fee that isn't paid yet, for one company or the **Whole group**, in age bands. Open one to see its chases.

- **Note a chase** keeps a note of a call or email (for example "Rang Sam, paying Friday").
- **Draft a reminder email** writes a reminder for you to check and change, firmer the more it's been chased. Press **Send** to send it. It's noted as a chase.
- **Mark paid** when the money is in.

## Aged debtors and creditors

**Aged debtors** (under Money in) and **Aged creditors** (under Money out) show one line per client or supplier, with what's **Not due yet**, **1–30 days over**, **31–60 days over**, **61–90 days over** and **Over 90 days**. Open a line for its invoices. **Download** saves it as a spreadsheet. Supplier due dates use the supplier's payment terms (30 days if none are set) when their invoice doesn't give one.

**Statements (debtors):** press **Statement** on a client to check it, then download or email it. Choose **What's owed** or **Everything in a period**. To send several, tick the clients (or **Tick every client**) and press **Send statements**. Statements show our bank details from **Invoice settings**.

## Supplier invoices and approval

Every supplier invoice is checked by its budget owner (who raised the PO, the job's PM, the show's team, or whoever set up the hire) before it's paid. Overheads go to Finance. The invoice's panel shows its **Approval**: waiting, **Queried** with the reason, or approved and by whom. Budget owners approve on **Invoices to approve**, reached from the **Approvals** page. See [Approvals](/help/approvals).

Supplier invoices come in through **Emailed in**, from Crew self-bills, or typed in by hand.

## Payment runs

**Money out › Payment runs** pays approved supplier invoices together.

1. Press **+ New payment run**, pick the bank account it's **Paid from** and the **Pay day**, and tick the approved invoices to pay. Each bank account has its own run, so companies with their own account (like TWS) are never paid in the same run as the others. You can also make a run by ticking supplier invoices and pressing **Put on a payment run**.
2. Check the run. Each supplier shows the bank details it pays to. You can change how much is paid on each invoice, **Take off** an invoice, or **Add invoices**. **Add bank details** (or **Change**) where they're missing.
3. Someone other than whoever made the run, whose approval limit covers it, presses **Approve run** (or someone who can pay alone).
4. Press **Download Wise file** and upload it in Wise Business › Batch payments. If the file was made before, the Hub warns you: only make it again if it was never uploaded, as uploading it twice pays everyone twice.
5. Once Wise has sent the payments, press **Mark all paid**.
6. Under **Remittances**, check each supplier's email, tick the ones to send and press **Send ticked remittances**.

The Wise file waits while any supplier has no bank details, or new or changed bank details that haven't been checked by phone. **Delete draft** puts a run's invoices back on the list to pay.

## Crew self-bills

**Money out › Crew self-bills** makes the self-bills for crew who are paid by self-billing. Pick the crew **Pay day**: each person's self-bill shows their confirmed days up to the cut-off and their approved expenses, and whether it's **Ready**, or held and why (no self-billing agreement, no bank details or no rate). Press **Make the self-bills**. Each becomes an approved supplier invoice, **Waiting for a payment run**, and can be opened as its **PDF**.

## Supplier statements

**Reconciliation › Supplier statements** checks a supplier's statement against the Hub. Pick the supplier and upload the statement: a PDF (read by the Hub's AI reader, which only takes what's printed) or a CSV (the Hub guesses the columns; change them if needed). Each line shows **Matches**, **Not in the Hub** (ask for a copy, or it may still be waiting in Emailed in), **Different amount**, **We've paid it** (send them the remittance) or **Void in the Hub**, and the Hub's unpaid invoices they don't list show as **Not on their statement**. Both balances are shown. Nothing is saved.

## Bank (Wise)

**Reconciliation › Bank (Wise)** shows money in and out of every Wise business account (each currency and jar), read from Wise every hour, or straight away with **Check Wise now**.

**Each company has its own page.** PSG and TWS each have a Wise business account. At the top of the page every account is listed with its balances (currencies and jars): choose the company it belongs to next to it. Then a button for each company sits above the lists: press one to see only that company's payments, with the number waiting on each. **All** shows everyone's. A company's payments are only matched (by the Hub or suggested to you) to that company's invoices; companies that share a bank account count as one. Payments in other currencies are listed to match by hand, in pounds. Money moved between your own balances or jars isn't shown.

**The Hub matches what it's sure of by itself**, as soon as Wise is read: money in with the invoice number in the reference (or the same amount from a payer with the client's name), money out to a supplier invoice the same way, card spend to the expense with the same amount within 3 days, and payees you've told it how to code. Only when there's one clear match: anything with two possible matches waits for you. These show under **Recently dealt with** marked **Matched automatically**, each with **Undo**.

**Money in to match:** each payment shows the invoices it's probably for. **Match to …** records the payment on that invoice; **Another invoice…** lets you type the number; **Not a client payment** sets it aside.

**Money out to reconcile:** every payment out needs dealing with, so the books and reports stay right.
- **Match to** a supplier invoice records the payment on it. If it's already paid (say through a payment run), it says **Tick off**: that just marks it as seen leaving the bank, so nothing is paid twice. **Another supplier invoice…** finds one by the supplier's invoice number.
- **Match to expense** for card spend (or paying back a claim) marks the expense paid.
- **Code it…** for anything with no invoice in the Hub: direct debits, Wise fees, bank charges. Pick the nominal code and the VAT (20%, zero rated, exempt for bank charges and insurance, or no VAT for wages, HMRC and transfers) and say what it was for. Leave **Code … like this automatically from now on** ticked and the same payee is coded by itself next time. It goes to Sage as a bank payment and counts in the VAT summary.
- **Upload receipt** keeps a receipt or other paperwork with the payment (PDF or photo).
- **Our own account** sets aside money moved to another of our own accounts.

Everything matched or coded goes to Sage in the next export. **Undo** puts a line back (taking off the payment, or putting the expense back as it was), unless it has already gone to Sage.

Wise only lets the Hub read the account's activity list without a person passing a check, so the hourly feed doesn't have payment references. For those, download the statement from Wise as a CSV (Statements › CSV), open that company's page and press **Upload a Wise CSV**: payments already in the list aren't added twice, and the Hub matches what it can straight away. A payment the hourly feed has already read gets a different ID in the CSV, so a CSV row with the same day, amount and direction as a payment already in the list is left out (the upload tells you how many). As a CSV can be edited, the Hub only matches CSV payments by itself when the reference has the invoice number in it: card spend, payments ticked off against a run and remembered payees wait for you.

**The Wise balances** show at the top of the page, read every hour. Each company's bank balance on **Cash flow** is filled in from its account's pounds, jars included, so the forecast starts from the real figure. Leave an account's company as **Not chosen yet** if that company also banks elsewhere, and keep typing its total on Cash flow.

**Connecting it (once):** an admin presses **Make the key** on that page. In Wise, add the Hub's public key (Settings › API tokens › Manage public keys), then make an API token with Read only access and put it in Railway as WISE_API_TOKEN.

## Cash flow

**Reports & Sage › Cash flow** starts from each company's bank balance and shows what's due in and out, by week (**13 weeks**) or by month (**12 months**), and the bank at the end of each. Anything past its date and still unpaid counts in the first column.

- **Money in**: sales invoices, PM fees, hires to invoice and repeating invoices.
- **Money out**: supplier invoices, crew pay and sub-hires, purchase orders not invoiced yet, and show costs we pay.
- **Regular money in and out**: things the Hub can't see, like wages, rent, loan repayments or VAT. Add one with the amount, how often, the first date and (optionally) the last.

Click a figure to see what's in it. Pick one company or the **Whole group**. **Update a balance** types a bank balance; one filled in from the Wise feed keeps itself up to date. Companies that share a bank account have one balance: set that up under **Shared bank accounts**.

## App revenue

**Reports & Sage › App revenue** shows what PSG's own apps (x-over, Stage Door, Stagecycle and Nightrun) billed their customers, what they were paid, what's owed and any failed payments, month by month, as each app reports it, with their monthly recurring income. Bills include VAT. It's read-only: each app's own billing is the record.

## Projections

**Reports & Sage › Projections** holds each company's yearly projections: the weekly cash, the staff plan and, as they're built, the monthly P&L, balance sheet and purchase tests (what buying something would do to the cash). Only admins and people with the **Projections** tick see it. Finance staff on **View only** can look but not import or delete.

**Pay is private.** The staff plan shows each person's pay only to admins and people with the **See salaries** tick as well. Everyone else sees the roles and the months they're paid, with the pay hidden. Both ticks are in **Admin › Users**, under Finance.

**Importing a workbook:** press **Import a workbook** and pick the company's projections spreadsheet (the one with the Cashflow and Staff Salaries tabs). The Hub reads the weeks, every line on the Cashflow tab (not the totals), the show notes above the weeks and the staff plan, and finds the company from the name at the top. Production Solutions Group also covers Rental/Crew and PSG Apps: each line is put on a part of the company (rentals and crew income go on Rental/Crew), which you can change.

**Week dates from another year:** a workbook copied from another year sometimes keeps that year's week dates. The Hub goes by the year in the Cashflow tab's name (Cashflow 31-03-28, say) and starts the weeks on that year's first Monday (the one on or before 1 April). The preview says when it has done this, so check the figures belong to that year. It also says when the workbook names a different company from the one you chose (a copy of another company's workbook, say).

**Sage codes:** every line goes on a Sage code. The workbook's own codes are older than Sage's (it has 4100 for Production Management where Sage has 4000), so the Hub matches by the line's name instead and shows how: **Matched** lines are sure, **A guess – check** lines are its best idea, and lines with no good match need you to choose a code or **Leave this line out**. Nothing can be imported until every line has a code. Your choices are remembered, so the next import of the same workbook needs far less checking.

**A Sage code that isn't on the list yet:** choose **+ New Sage code…** in the line's picker, type the code and its name as they are in Sage (the workbook's own code and the line's name are filled in where they help), and press **Add**. The code goes on that company's list of Sage codes (Sage 50 export › Nominal codes; TWS has its own list) and is picked for that line; add it in Sage too. A code has to suit the line's section (income 4000–4999, cost of sales 5000–6999, running costs 6000–8999, purchases 0001–0999, tax and loans 2000–2999). The same **+ New Sage code** is under the Sage code when you add or change a line, and in **Purchase tests**. Anyone who can change projections can add a code; renaming or hiding one is done on the Nominal codes page.

**Versions:** each import is saved as a new version of that company's year, labelled from the file name (V8, for example), and the newest is marked **latest**. Deleting the last version of a year removes that year. Changes go straight into the version you have open, so press **Save as new version** first if you want to keep it as it was (handy for trying an idea). **Rename** changes its name.

**Start next year:** on a company's latest year, **Start next year** makes the year after from this year's main version: the same lines and rules on the same weeks of the year, and the staff plan on this year's pay. Next year's cash, VAT owed, balance sheet and loans at the start follow on from this year, and keep up when it changes. The button only shows when there's no year after it yet.

**Reading the grids:** the weekly grids have a firmer line where each month starts, and the line and week under your mouse light up, with the line's name and the week's date.

**The weekly cash:** opening a version shows every week of the year, grouped like the workbook (income, other money in, investments, taxes, loans and finance, cost of sales, running costs), with each section's total, then money in, money out, the net and the cash at the end of each week. Weeks with show notes have a yellow dot: hover over the date to read them. The cards at the top show the cash at the start, the **lowest point** (and its week) and the cash at the end; if cash goes below £0 it says so in red.

**Changing figures:** click a week on a line to type a new figure (Enter or Tab moves to the next week, Esc cancels). Click a line's name to change its name, Sage code, part of the company or VAT, to delete it, or to change how it's worked out:
- **Typed week by week** (as imported). "Set every week to" fills the whole year in one go.
- **The same amount repeating**: every week, every month (in its first week: the week whose Friday is in that month, so a month that starts on a Saturday or Sunday is paid the week after), every quarter (every third month from the first) or once, from one week to another. The year runs 53 weeks, from the end of March to the start of April, so "every month" lands 13 times: the last week is the next April's first. That last week is left out of the P&L and balance sheet, which run April to March.
- **A percentage of other lines**, for costs that follow income: for example crewing at 94% of the crew income with the VAT taken off first (÷ 1.2). It follows when those lines change.

Figures from a rule are blue and can't be typed over; switching the line back to typed keeps them so you can change them week by week. **+ Add a line** in a section adds a new one (at £0 every week).

**VAT:** with **Work out VAT each quarter** ticked (the normal setting), the Hub takes a sixth of the VAT-able money in, less a sixth of the VAT-able money out, for each VAT quarter, and pays it a month and 7 days after the quarter ends (or shows it coming back, when more was spent). Choose the months your VAT quarters end. **VAT owed at the start** is the VAT for the quarter already running when the year begins, paid with that quarter. Typed VAT lines (Sage 2202) are greyed out so VAT isn't counted twice. Untick it to use the typed VAT lines instead, as the workbook did. Hover over a week on the worked-out VAT line to see the quarter it's for.

**Cash at the start** is the bank balance at the start of the first week (the workbooks start at £0, so put the real figure in).

**Whole group** adds up each company's main version for a year (the newest, unless another is marked main): each company's net cash and cash at the end of each week, and the group's total, with the group's lowest point. Rental/Crew and PSG Apps are inside Production Solutions Group, so they aren't counted twice. Money between the companies isn't taken out.

**Group report (PDF):** on **Whole group**, this gives the whole year for the group at any time: each company's figures, money in and out over the year for the group and each company, cash by month, the group's P&L by Sage code, its balance sheet and the weekly cash by company. It has no pay in it.

**Group P&L and balance sheet:** the Whole group view has three tabs: **Weekly cash**, **P&L** and **Balance sheet**. The P&L adds each company's P&L up, Sage code by Sage code and month by month, with a table of each company's sales, gross profit, profit before tax, corporation tax and profit after tax and the group's total. Corporation tax is each company's own estimate added up: a loss in one company isn't set against another's profit. The balance sheet adds each company's balance sheet up, line by line, for the start of the year and the year end, with each company's year-end cash and net assets. A company whose own balance sheet doesn't balance is flagged. Money between the companies (inter-company charges, money one owes another, shares one holds in another) isn't taken out, so the group figures are the companies added together rather than consolidated accounts.

**P&L:** the **P&L** tab adds the weeks into months (April to March), worked out from the weekly cash and counted when paid, like the workbook. Figures are shown without VAT. It's set out by Sage code: 4xxx is sales, 5xxx and 6xxx cost of sales (giving the gross profit), and 7xxx to 9xxx overheads (giving the net profit). Lines on balance-sheet codes (purchases of equipment and vans, loans, VAT, corporation tax, dividends) aren't in the P&L; they move the balance sheet instead. A week counts in the month its Friday falls in, because payroll is paid on the month's last Friday: so a month's last week is the one holding its last Friday. For Production Solutions Group, the buttons at the top show the whole company or one part (PSG, Rental/Crew or PSG Apps) on its own lines. Hover over a Sage code to see which lines are in it.

**Corporation tax** is an estimate for the whole company: 19% on profits up to £50,000, 25% over £250,000, with marginal relief between, the limits shared with associated companies (blank means the other companies in the Hub). Depreciation is added back, and with **Annual Investment Allowance** ticked, purchases come off taxable profit in full (cars don't get it). Losses aren't carried. Check it with the accountant.

**Balance sheet:** the **Balance sheet** tab shows last year end and this year end. Put last year end's figures in once for the year (every version shares them): type them, or press **Load a Sage trial balance** and choose the trial balance exported from Sage as a CSV (or .xlsx). Its bank and VAT figures can also become the version's cash and VAT at the start. Reserves at the start are what's left, so the start always balances. Through the year:

**Loan interest:** a repayment line in **Loans and finance** on a loan code (23xx) can have an **Interest rate (% a year)** and what's **Owed at the start of the year**. Change the line to fill them in. With both filled in:
- interest builds up each week on what's still owed;
- each repayment pays the interest built up first, and the rest comes off the loan;
- the interest goes in the P&L as **7903 Loan interest paid** (so it also lowers the corporation tax), and the loan on the balance sheet goes down by the rest;
- the cash doesn't change: the repayment is still paid in full.

The **Balance sheet** tab lists each loan with a rate: what was owed at the start, the interest, what was paid off and what's owed at the year end. Interest the repayments don't cover by the year end is added to the loan (and counts in the P&L in March), and the tab says how much. Leave both boxes blank and the whole repayment comes off the loan, as before.

In a year that follows on from the year before, a loan line with its boxes left blank carries on from last year's loan line with the same code and name: it starts at what that one owed at the year end, at its rate. Type over either box to change it.

**Counted when earned:** the P&L normally counts money when it moves through the bank, like the workbooks. On the **P&L** tab, choose **Counted when earned** to see it as the work is done, as management accounts do. Put in the days clients usually take to pay you and the days you take to pay suppliers (Sage's aged debtors and creditors show them). Then:
- sales move earlier by the clients' days, and costs of sales and overheads by yours, to the nearest week;
- wages and NI (70xx), bank charges and interest (79xx), depreciation and tax are paid when due, so they don't move;
- what's paid in the first weeks was for last year's work, so it comes off; the last weeks' work is paid after the year end, so it's taken as what was paid in those weeks.

A table shows sales and costs paid, the changes, and what was earned. A check line compares the first weeks' receipts with the money owed to you at the start, to show whether the days look right. The PDF adds the P&L counted when earned when the days are set.

**Following on from the year before:** a later year (the year to March 2028, say) can take its starting figures from the year before. Choose **Start from the year to … instead**, on the Weekly cash or the Balance sheet tab: cash at the start, VAT owed at the start and last year end's balance sheet then come from the year before's newest version's year-end figures, and change whenever it does. While a year follows on, those figures can't be typed. **Type my own instead** stops following and keeps today's figures as typed ones, ready to change. A later year imported from a workbook follows on by itself when the year before is already in the Hub. Loading a Sage trial balance also stops it following.
- purchases on fixed-asset codes (0xxx) add to fixed assets, less depreciation if it's switched on (straight line over the years you choose, from the month bought, plus a year's depreciation on what's held at the start)
- loans in and repayments move the loans (less the interest, for a loan with a rate: see below); VAT owed follows the VAT; corporation tax adds this year's estimate (paid next year) and comes down with corporation tax payments (Sage 2110)
- the profit after tax adds to reserves, and dividends (3xxx lines) come off.

Stock, money owed to us and money we owe carry on from the start unless you type this year end's figure; the change then goes into the P&L. A line at the bottom says whether it balances.

**Download Excel** saves the version as a workbook with the weekly cash, the P&L and the balance sheet (no pay). **Download PDF** opens it as a landscape PDF to save or print: a summary, cash by month, the P&L, the balance sheet and the weekly cash (13 weeks a page), also with no pay. The monthly pages and the summary cover the year itself; a week after the year end is left out of them and noted.

Both downloads also carry the **Actual so far** figures (by month and by Sage code, and the cash from the real bank balance on), the **Purchase tests** (as it is, with the ideas switched on, and each idea on its own), and a **comparison with the version saved before it** (headline figures, then each Sage code whose year total is different). In Excel each is its own sheet; in the PDF they come after the weekly cash. To compare with a different version, open **Compare** on the year, pick the two versions and use **Download … with this comparison: Excel · PDF**. None of them has anyone's pay in it.

**Staff plan:** under the weekly cash. Each person has a role, a name (or "New post"), who employs them, the months they're paid (April to March: click a month to switch it) and a yearly salary, paid as a twelfth each month. The Hub works out the rest:
- **employer NI**: 15% of pay above £5,000 a year, a month at a time (above £5,000 ÷ 12). Directors are worked out on the year's running total, as payroll does.
- **pension**: 3.5% of the whole salary.
- type a yearly NI or pension figure for someone to use theirs instead (clear it to go back).
- **Employment Allowance** (£10,500) comes off the company's NI from April until it's used, if the company claims it (tick). HMRC usually allows only one claim across connected companies, so check with the accountant.

**Sections and order:** put people into sections you name (Management, Workshop and so on) by typing in their **Section** box. Each section shows its people's pay, NI and pension added up. Drag a person by the handle at the start of their row to move them up, down or into another section, or drag a section's heading to move the whole section. **Rename** on a section's heading renames it for everyone in it. **Job title** and **Name** can be changed by clicking them. **+ Add a person** adds someone (a name left blank shows as "New post").

The rates are kept for each company and year, shared by every version: check them each April. Someone employed by another company is shown greyed out and not counted (their own company's projection counts them); Rental/Crew and PSG Apps staff count in Production Solutions Group.

To put the staff plan into the cash, use **Put the staff plan into the cash**: choose the wages, NI and pension lines (the Hub guesses them by name) and press **Work these out from the staff plan**. Their typed figures are replaced, so save as a new version first to keep them. You can also set any line to **From the staff plan** in the line editor. Wages are paid in each month's last week. NI and pension go with the wages, or the month after in the week holding the 22nd (then March's falls into next year). For Production Solutions Group, a line can cover everyone, or only the people its part employs.

**Pay review:** pay reviews are on 1 April, the first month of the projection year. Salaries in the staff plan (typed or imported) are last year's; set **Pay review from 1 April** (a percentage, 0% to start) and the plan pays the reviewed salary all year, with NI and pension following. Where someone's new salary differs, type it in their **From 1 April** box (it shows the worked-out figure in grey until you do; clear it to go back to the review). The review is for the company's year, so every version shares it.

Changing people and pay needs the **See salaries** tick as well as edit access. Without it you see roles and months, and the company's monthly totals (wages, NI, allowance, pension), but no one's pay.

**What the Hub knows:** under the weekly cash, the Hub offers what it already knows for the rest of the year, from this week on: everything on **Cash flow** due in or out (sales and purchase invoices, repeating invoices, PM fees, hires to invoice, purchase orders, crew pay and sub-hires, show costs, regular items) and the **weighted pipeline** (open deals with a value and a close date, at their stage's percentage, plus VAT, paid 30 days after closing). It's grouped by source and, for Production Solutions Group, by part (PSG, Rental/Crew, PSG Apps). Overdue money counts in this week. Click a source to see what's in it.

Nothing changes unless you ask. Choose a line and press **Use these** to put that source's weeks onto it from this week on. Earlier weeks stay as they were, and a line on a rule becomes typed. The line remembers its source: the panel shows it in green when they agree, or amber with the line's own figure when they don't. The Hub only knows what's booked, which is usually less than the year will bring, so it suits costs and income already agreed better than a sales forecast. Items on Cash flow with no company aren't offered: give them a company there.

**Bank balance:** the panel also shows the bank balance the Hub has (typed on Cash flow, or filled in each day by the Wise feed). A balance within a week of the first week can be used as the cash at the start. During the year, it shows the latest balance against what the projection expected at the start of that week; **Line the start up with the bank** moves the cash at the start by the difference, so the projection meets the bank that week.

If a staff row's NI was worked out on the rate from before April 2025, the import tells you how many: NI and pension are worked out again on today's rates in the staff plan.

### Actual so far

**Actual so far** (a tab on each version) puts the real money next to the projection for the weeks that are over, without changing anything. It shows money in, money out and net (projected, actual, difference), then the same by month and by Sage code, biggest difference first. Actual figures come from the Wise feed, each line coded by the invoice, expense or Sage code it's matched to, plus payments recorded on the company's invoices that no bank line covers (a cheque, cash, another bank). Bank lines set aside on Bank (Wise) are left out; lines not matched or coded yet count in the totals under **Not coded yet**. Like the bank, actual figures include VAT.

**From Sage** (at the bottom of Actual so far) sets Sage's own figures against the projection's P&L. In Sage 50, run **Nominal Activity** (or a transaction list) from the first day of the year to today and export it as a CSV with the Date, N/C and Debit and Credit (or Net) columns, then choose **Upload a Sage export**. The Hub keeps the P&L codes (4000 and above), adds them up by month and compares the whole months the export covers: sales, cost of sales, overheads and profit, then each Sage code, then profit month by month. Sage counts invoices on their date and the projection counts money when it's paid, so a month can be out without anything being wrong; the year so far is the better guide. The figures are shared by every version of the year; upload a newer export to bring them up to date, or **Take these off**. They're in the Excel and PDF downloads too.

**Cash from the real bank balance:** the latest bank balance (from the Wise feed, or typed on Cash flow) is taken as the start of its week, and the projection's weeks run on from there. The chart shows both lines, and the year end and lowest point are given from the real figure. To start the projection itself from the bank, use **What the Hub knows** under the weekly cash.

### Purchase tests

**Purchase tests** (a tab on each version) shows what buying something would do to the cash, without changing the projection. Give it a name, the price before VAT, a fixed-asset Sage code (and the part of the company, for Production Solutions Group), and how it's paid:

- **All at once** in a chosen week.
- **Deposit, then the balance**: a deposit as a percentage of the price, and the week the rest is paid.
- **On finance**: a deposit, then a monthly payment for a number of months from a chosen week. The VAT on the whole price goes with the deposit (as hire purchase usually works) and the monthly payments have no VAT. Payments after the year end are shown separately, and so is what the finance costs over the price.

VAT at 20% is added unless you untick it, and **VAT back with the next VAT quarter** takes it off again in that quarter's VAT payment (using the version's VAT quarters). You can also show depreciation over a number of years, for the P&L.

**Try it** adds a purchase once, without saving: anyone who can see projections can try one. **Save the idea** keeps it; saved ideas that are ticked are added together as **With the ideas**, and each idea is also shown on its own. The chart shows the cash at the end of each week as it is and with the ideas; hover for the figures. If the lowest point goes below the **Warn when cash goes below** level (£0 unless you change it), it's shown in red.

When you decide, **Add to the projection** turns an idea into ordinary lines in that version: the purchase on its code (and on finance, the finance coming in and the monthly payments, on Hire Purchase 2310). Use **Save as new version** first if you want to keep the version as it was. Save as new version keeps the ideas too.

### Compare versions

When a company's year has more than one version, press **Compare versions** beside the year. Choose two versions (the one before the newest and the newest, to start with; **Swap** turns them round). You see:

- **A summary** for each: cash at the start, money in, money out, the lowest point and its week, cash at the end and the P&L profit (and after tax), with the difference. Green is better, red is worse.
- **A chart** of both versions' cash at the end of each week, and the week they differ most.
- **What changed**: each version's year total by Sage code (and part of the company, for Production Solutions Group), with the line names under each, and the difference. Lines are matched by Sage code, so a line renamed between versions still lines up. Unchanged codes are hidden unless you tick **Show unchanged too**.

Anyone who can see projections can compare; no pay is shown.

### The main version

Each year has one **main** version: the one the **Whole group** adds up, the year after follows on from, and the Monday warning checks. Until you choose one it's the newest. To choose, press **Make main** beside a version on the list (**Unmark main** goes back to the newest). Deleting the main version also goes back to the newest. "What if" versions can then be saved without changing the group's figures.

### Last year's corporation tax and losses

**Paying last year's tax:** the corporation tax owed at the start (on the Balance sheet tab, from last year end's figures) is paid automatically 9 months and a day after last year end, as a blue line on the Weekly cash (**Last year's corporation tax**, Sage 2110), and it's in both downloads. It clears the tax owed on the balance sheet. It's left off if any line on 2110 is typed, so it's never paid twice. Untick **Pay last year's corporation tax automatically** on the Balance sheet tab to switch it off.

**Trading losses brought forward:** type them on the Balance sheet tab (under Depreciation and tax). They come off this year's taxable profit before the tax is worked out, and the P&L's corporation tax note says how much was used and how much is carried to next year (what's left, plus any loss this year). A year that follows on from the year before takes its losses carried forward from there.

### Money between the group's companies

When a line is money to or from another company in the group (a recharge, a management fee, rent between the companies), choose that company under **Money to/from another company in the group** on the line. The company's own figures and its tax stay as they are, but the **Whole group** P&L leaves the line out, so money that only moves inside the group isn't counted as sales or costs. The group P&L lists the money between each pair of companies, with a warning when only one side has marked it, or the two sides don't match.

**Group relief:** when one company makes a loss this year and another a profit, the group P&L shows how much tax the loss could save if it were set against the other company's profit (largest profit first). That's only allowed for a 75% group, so check with the accountant. The figures above it don't include it.

### Signing off a version

When a version is agreed (sent to the bank, say, or approved by the board), an admin presses **Sign off** on it and can add a note. It's then locked: nothing in it can change (its lines, staff plan or settings), it can't be deleted, and it opens read-only with who signed it off and when. While any version of a year is signed off, the year's shared figures (last year end, staff rates, tax settings) are locked too. A year that follows on from the year before has its starting figures fixed when it's signed off, so the year before can't move it. You can still rename it, mark it main, and **Save as new version** to make changes in a copy. Only an admin can sign off or **Unlock**.

### Rolling the real figures in

On **Actual so far**, **Roll the real figures in** makes a re-forecast without retyping anything: a new version with the real money in the weeks that are over, and this version's figures for the weeks still to come. It shows what would change first (cash at the end, lowest point, profit), and the version it came from stays as it is.

- Each line takes the real money on its Sage code for the weeks that are over (the first line on a code takes it all; other lines on that code, and lines with no real money, get £0 for those weeks). A line on a rule becomes typed.
- Real money on a code the version has no line for gets a new line, named "(real)". Bank lines not coded yet go on 9998 Suspense: code them on **Reconciliation** first for a better picture.
- VAT in those weeks is the VAT really paid (on 2202), in place of the worked-out VAT; the worked-out VAT carries on for the quarters still to pay.
- The real weeks show in green on the Weekly cash.

### What if

The **What if** tab tries changes without saving anything: sales up or down, cost of sales and running costs up or down (as a percentage), customers paying later and suppliers being paid later (in weeks; wages from the staff plan aren't moved). Changes apply from this week on. Costs worked out as a percentage of income move with it. It shows money in and out, cash at the end, the lowest point from now on and the profit, as it is and with the change, with a chart; money pushed past the year end is in next year instead. To keep a change, make it on the lines and save a new version.

### Years at a glance

When a company has more than one year, **Years at a glance** (above its years) shows each year's main version side by side: cash at the start and end, money in and out, the lowest point, sales, gross profit, profit before and after tax, losses carried on, and the balance sheet at the year end. Click a year to open it.

### Quarterly reviews

**Quarterly reviews** (beside each year) has a review for each quarter of the year. When a quarter ends, the Hub makes a draft review for each company against its main version, and tells everyone who can open Projections (**Projections: a quarterly review is ready** in your notification settings). You can also start one for any quarter that's over.

A review shows:
- the quarter and the year so far: money in, money out and net, projected against real, with the difference;
- the quarter by Sage code, biggest difference first, with a comment box for each;
- a re-forecast: the version with the real figures rolled in to the quarter end, against the version as it was;
- the cash outlook: the lowest point from the quarter end, and the bank balance;
- **How the quarter went** and **What we'll do**.

**Work the figures out again** updates the figures while it's a draft (after coding more bank lines, say, or changing the main version). **Save the re-forecast as a version** saves the re-forecast as a new version of the year. **Download PDF** gives the review pack. An admin signs it off, which fixes it; an admin can unlock it.

**The group review pack:** on **Whole group**, the **Group review pack** buttons (one for each quarter that's over) give one PDF for the whole group. It has:
- each company's sales, profit and year-end cash, with its review status for the quarter;
- the quarter projected against real, from each company's review;
- cash by company at the quarter end, and the lowest point from there;
- the group's P&L by month and its balance sheet;
- the comments from each company's review.

A company with no review yet shows as "No review yet". The pack has no pay in it.

**Branded reports:** every Projections PDF (a version, a quarterly review, the group pack) has a coloured band with the company's logo on each page, with headings and table heads in its colours.
- Each company uses its own logo and colour from its company settings (the ones its space uses). If those aren't set, it uses its Marketing brand's colour and cleared logo.
- PSG, Rentals & Crew and the Apps (Night Run, Stagecycle, x-over) use PSG's navy and blue with the PSG logo, because their money goes through PSG.
- A company with no logo or colour anywhere gets a plain grey band with its own name.
- The group pack has PSG's look, apart from each company's comments page, which is in that company's own look.

### Next 12 months

**Next 12 months** (above a company's years, and on **Whole group**) shows the cash for the 52 weeks from this week. It runs across the year end into the next year's main version, so in January you still see a year ahead. It shows the cash at the start, the lowest point, the cash in 12 months and the weeks below £0, with a chart and a table by month. It tells you when:
- there's no projection for the next year yet, so the weeks stop short;
- the next year starts from its own cash instead of following on from this year's end.

It shows the projection, not the bank: the real money so far is on **Actual so far**.

### The Monday warning

Each Monday the Hub checks each company's main version for the year we're in, and tells everyone who can open Projections when:
- the cash from today on goes below that version's warning level (set on the **Purchase tests** tab), worked out from the real bank balance where the Hub has one, or
- the real money so far is further from the projection than the year's alert level (set on **Actual so far**: £10,000 to start; blank or 0 turns it off).

It comes in the Hub, and by email if you choose (**Projections: Monday warning** in your notification settings). **What would it say today?** on Actual so far shows the warning now, without sending anything.

## VAT summary

**Reports & Sage › VAT summary** shows the VAT return boxes (1 to 9) for a period, from the Hub's own records on the invoice basis: numbered sales invoices and credit notes by their date, purchase invoices by their date, paid expenses by their date, and VAT reclaimed on bad debts written off. It starts on the last complete quarter; change the dates for your VAT period. **Sage 50 is still what you file from**: use this to check Sage's return. Inter-company bills and anything typed straight into Sage aren't included. Sales drafts not yet numbered aren't counted, and nor are supplier invoices still waiting for approval, as the Sage export doesn't send them until they're approved; it tells you how many of each (and the VAT waiting).

## PSG and TWS: two Sage companies

The Workshop Stoke (TWS) is its own Sage 50 company, with its own nominal codes, account codes, VAT number and import file. Production Solutions Group's Sage also covers Rentals/Crewing and PSG Apps.

- **Which company:** an invoice goes to the Sage of the company it's for. A show's expenses go to the Sage of the show's company; expenses with no show go to PSG's. Wise lines go to the Sage of the account they came in on.
- **Codes:** each company has its own list. Invoices, expenses and Wise lines for TWS pick from TWS's list, and Projections for TWS use TWS's codes. TWS's list starts as a copy of PSG's. To load TWS's real list, open **Sage 50 export**, choose **TWS Sage**, open **Sage codes and nominal list**, then press **Load TWS's list from Sage**. Choose the nominal list exported from TWS's Sage as a CSV, or copy the text out of its PDF and paste it in. Codes in the file are added or renamed. Codes not in it are hidden, and anything already coded to them keeps its code.
- **Suppliers:** each supplier has a code for their PSG invoices and another for their TWS invoices.
- **The Sage file:** choose **PSG Sage** or **TWS Sage** at the top of **Sage 50 export**. Each has its own settings (sales, purchase, bank and bad debt codes), its own file and its own list of exports. A client or supplier has a separate account code in each company's Sage.
- **VAT summary:** choose **PSG** or **TWS** for each company's own VAT return.

## New clients and suppliers in Sage

A client or supplier that isn't in Sage yet doesn't hold their invoices back: the export sets them up in Sage too.

- **Their code:** the Hub picks one from the name the way Sage does: the first 8 letters and numbers, so 1st Containers (UK) Ltd becomes 1STCONTA. If that code is taken, the end becomes a number (1STCONT1). They're listed under **New accounts** on **Sage 50 export** before you make the file. Change a code there and press **Use this code**. If one is in Sage already, type its Sage code and press **Already in Sage**, so it isn't set up twice.
- **The files:** an export with new accounts downloads up to three files. In Sage 50, import them in this order: **File › Import › Customer records** (the "new customers" file), **File › Import › Supplier records** (the "new suppliers" file), then **File › Import › Audit trail transactions** (the import file). Each holds the name, address, contact, phone, email, website and payment terms from the Hub (and a supplier's default nominal code). All three can be downloaded again from **Exports made**.
- **Held back instead:** a client or supplier with the same name as another record that already has a code (Valda Energy Ltd and Valda Energy Limited, say) is held back, as it's probably the same business. Link the invoice to the record that has the code, or give this one its own code and press **Set up as new**.
- **Putting an export back** sends its new accounts again, with the same codes.
- PSG's and TWS's Sage are set up separately: a supplier in PSG's Sage is set up as new in TWS's the first time they have a TWS invoice.

## Payments from Sage

If a payment is entered in Sage rather than the Hub, bring it across so the Hub's invoice shows as paid too. In Sage 50, export the customer receipts for a date range (the audit trail or a customer activity report) as a CSV file. On **Reconciliation › Payments from Sage**, upload it. The Hub works out which columns hold the invoice number, amount and date (change them if it guessed wrong), uses only receipt rows (Sage types SR and SA) when there's a type column, and shows what will happen to each: **Will record**, **Already in the Hub**, **No match**, **Void invoice** or **Check** (more than is left to pay). **Record payments** records the matches. Sage has them already, so they're never sent back in the next export, and uploading the same report twice is safe.

## Bad debts and refunds

**Write off as a bad debt** (on a sales invoice with money left on it) clears what's left, after asking why. It shows **Written off** and drops out of money owed. The next Sage export credits it to the bad debt code (8100, changeable under Sage codes). UK VAT bad debt relief can only be claimed 6 months after the later of the invoice date and its due date: if it's that old, the VAT is reclaimed in the same export; if not, it goes to Sage without VAT, and the Sage page's **Fix by hand in Sage** list says the date from which you can claim it. Taking the write-off off (Remove, in its payments) puts the invoice back as owed.

**Refunds:** when more has been paid against an invoice than it's for (usually a credit note raised after it was paid), it says **Overpaid by £…** with **Record a refund**. Record the money you've paid back from the bank. Sage's import can't take a refund, so it goes on the **Fix by hand in Sage** list to record there as a customer refund.

## Invoice To-Do

This is a list of invoices that still need raising, so nothing is forgotten.

1. Choose **+ Add**.
2. Enter the client and what the invoice is for. Add a production, amount, **Due by** date and notes if you have them.
3. Choose **Add**.

Tick the box when the invoice has been raised. Hover over a row to **Edit** or **Remove** it. You only see items for productions in companies you can see.

## Rentals & Crew

The rentals team flags what needs invoicing or paying here, instead of doing it themselves. You're told when something is flagged (change how in **My notifications → Settings**).

- **To invoice**: hires ready to invoice, with the client, the total and VAT, when it's due, the customer's PO and who to send it to. **Fees** are a crew job's fees invoiced on their own: before the job, for a client who pays first (sent when the job is confirmed), or on any crew job where the rentals team pressed **Flag fees only (expenses later)** while the crew's expenses are still coming in. Press **Mark invoiced**, then **Mark paid** when the money is in. Until then they stay at the top under **Crew job fees not paid yet**, and the job warns that they're not paid. The second invoice, once the expenses are all in, has only the crew expenses and anything added since. Set each client's **Crew job fees** (**Pay before the job** or **On account**) on their client page.
- **To pay**: crew ready to pay (one line for each person), sub-hires ready to pay their supplier, repairs a supplier has done, and travel and stay (hotels, tickets, mileage, per diems and expenses for the crew on a hire).

**Draft sales invoices:** on a hire or crew job to invoice (or a crew job's fees before the job), press **Make the draft sales invoice** when you're ready. The draft goes in **Sales**, ready to check, number and send. It isn't broken down: one line for the job (the job number, then the job name, then the amount) and one for its crew expenses (the job number and name, then **Crew expenses**); the job's Expenses sheet PDF is the client's breakdown. **Order No** is the client's PO, or the job number. Giving the draft a number ticks the flag off as invoiced, and a fees invoice paid in full shows the fees as paid. If the rentals team flags it again, a draft you've made is brought up to date until it has a number.

**Company and Sage codes:** the rentals and crew space has no bank account of its own, so its draft invoices are **Production Solutions Group**'s and print PSG's bank details. A crew job's fees line is coded **4007 Local Crewing** when everyone booked is crew, otherwise **4008 Production Staffing** (freelancers). Its **Crew expenses** line is coded **4906 Rechargable Expenses**. A crew expenses recharge invoice is coded 4906 too. You can change a line's code on the draft.

Or do it in Sage. Then type the Sage invoice number or payment reference (if you want to) and choose **Mark invoiced** or **Mark paid**. The rentals team sees it's done, with your reference. **Done** shows what's been dealt with; **Open it again** puts one back on the list. If the rentals team changes a hire after flagging it, the amount here is brought up to date until you mark it done. Marking it invoiced by hand removes any unused draft. You only see flags for companies you can see.

## Production Management

PSG's production management fees and retainers to invoice, show by show. Set a show's fee up here (**+ Add a show's fee** for a show that hasn't got one yet, or **Set up the fee** on its card) or on its Budget tab. **Upload the contract** and the Hub reads it into the editor for you to check before saving (the contract is kept with the fee, staff only). Or type it in: one payment or several stages, each payable on a date or a milestone (fit-up, first preview, opening night…) so its date follows the show, plus the retainer per playing week if it has one.

- **Stages:** a show's stage invoices usually go together. **Make the invoices** makes a draft sales invoice for each stage still to invoice, for the show's client and company, due on the stage's date, coded **4000 Production Management**. A stage with no date yet stops it: give the show its date, or type one on the stage. The show needs its client first.
- **Retainer:** billed monthly. Each month after it starts lists its playing weeks (Monday to Sunday) with their performances. Weeks with no performances aren't charged; tick one to charge it, or untick a playing week to leave it off. **Make the invoice** makes one draft for the month, a line per week, coded **4001 Retainer Production Management**. With several months waiting, **Or one invoice for all … months** puts them on one draft instead. See [Invoicing PM retainers](/help/invoicing-pm-retainers). A tour's weeks come from its venues' performance dates; otherwise from the show's performance schedule between opening and get-out.

Finish and send the drafts from **Sales invoices**. Invoiced and paid then show here and on the show. Deleting or voiding a draft puts its stage or month back to invoice. Stages invoiced outside the Hub (marked by hand on the fee) count as done.

## Expense recharges

Costs PSG has paid on a show, to recharge to the client at cost (no markup), show by show:

- **PSG expenses** from the show's Budget tab, at their **Net Cost** (before VAT; VAT goes on the invoice). One with only a Gross Cost waits until its Net Cost is added.
- **Haulage** ticked **Rechargeable to client**, at its actual cost. One with only an estimate waits for the actual cost.
- **Expense claims** linked to the show, at their net amount, once approved (or paid).

Every cost is recharged unless you leave it out. All the ready costs are ticked: untick one to keep it for a later invoice, or press **Don't recharge** if PSG is paying for it (**Recharge after all** puts it back). Costs that aren't ready yet show why.

Press **Make the invoice** whenever you're ready. It makes one draft sales invoice for the show's client and company, a line per cost (date, what it was, supplier), coded **4906 Rechargable Expenses** with VAT at 20%. You can change a line's code on the draft. The show needs its client first. Finish and send it from **Sales invoices**.

Each cost is linked to its invoice, so it can't be billed twice; the invoice number shows against it here and in **Production expenses**. Deleting or voiding the draft puts its costs back. Costs ticked **Invoiced** in Production expenses before (billed outside the Hub) count as done.

## TWS

Workshop managers flag a TWS build's invoices here once the build is confirmed: staged payments (each due on its own date), one payment upfront, or one after delivery. A build's invoices come together and go out together. Press **Make the draft sales invoices** on the build to put them all in **Sales**. Each draft has one line: the build number, its name and which payment (for example **Stage payment 1 of 3 (50%)**). **Order No** is the client's PO from the quote, or the build number.

TWS invoices print on TWS's own invoice: its name, address, company number and logo (from its company profile and space logo), not PSG's. Fill in TWS's company profile so they're right. Give each draft its number and send it from **Sales**: that ticks it off here. Or do them in Sage and press **Mark invoiced**.

## Emailing sales invoices

**Send to client** on an invoice drafts the email: "Good morning," (or "Good afternoon,"), "Please see attached invoice 3140 for payment." and "Thank you." Change it if you need to. The Finance email signature (Kind regards, Finance, the PSG logo, phone, email, website and the notice) goes underneath when it's sent. The invoice PDF is attached, with the crew expenses sheet for each job number the invoice covers: the same PDF as **Expenses sheet (PDF)** on Crew expenses. Untick a sheet to leave it out.

**Sending several:** tick invoices in **Sales invoices** and press **Send…**. Each box in the window is one email: a client's invoices to the same address go together ("Please see attached invoices 3140 and 3144 for payment."), with every PDF and their crew expenses sheets. Each box lists its invoices, with one **To** and **CC**. **Send on its own** splits an invoice into its own email. Drafts get the next number first. Invoices with no email address aren't sent unless you add one. When everything has gone you see a big **Sent** and the window closes itself; any email that didn't send stays open in red, with the reason, to put right and send again.

**Who it goes to:** **To** starts with the client's billing email. A client can have up to 5 (set on their client page, separated by commas), and they all go in the To box; add or take out addresses there before sending. Everyone in **To** and **CC** gets the same single email. **CC** starts empty: where the Hub knows the job's production manager, press **+ CC (their name) (PM)** to copy them in, or type any address.

**Knowing it went:** the email goes from finance@, so a copy is in finance@'s **Sent Items** and any bounce comes back to finance@. If the Hub can't send as finance@, it sends from the Hub with a hidden copy to finance@. The **Emailed** column in **Sales** shows the date it went, **Not sent** for an invoice that has a number but hasn't been emailed, or **Didn't arrive**. The Hub checks finance@'s inbox every 15 minutes: when an invoice email bounces (a wrong address, a full mailbox), the invoice shows **Didn't arrive** with the reason, its history notes it, and Finance get a notification. Fix the address and press **Send again**: that clears it. "Sent" means Microsoft took the email; the Hub can't tell whether the client opened it.

## Searching emailed invoices

In **Emailed in**, type in the search box to find an invoice by who it's from, its invoice number, PO number, subject, what it's for, where it was filed or an amount (e.g. £1,200). It searches whichever list you're on (**Waiting to check** or **Filed or set aside**), including older filed invoices.

## Freelancer invoices by email: labour and expenses

For the whole of crew expenses (checking claims, the expenses sheet, recharging the client and how they're paid), see the [Crew expenses guide (PDF)](/guides/psg-crew-expenses-guide.pdf).

When you **Add an expense** for someone who wasn't booked through the Hub, pick the **Job** from the list: crew jobs, hires (both from the last six months on) and shows with a job number. The claim is then on that job, so **Put … on the client's bill** puts it on that crew job or hire. If it isn't listed, choose **Not listed: type the job number**.

To put a job's claims in order, drag them by the **⠿** handle at the start of each one (or click the handle and use the up and down arrow keys). The order is saved, and the expenses sheet follows it. New claims go at the end.

On the expenses sheet, each mileage trip shows the first part of the postcode by each place, for example **Home (SW19) to York (YO1)**. Home comes from the person's **Home postcode**, which the office sets in the crew directory or they set in the crew app under **Me**. If that's empty, the postcode in the address on their supplier card (in the supplier register) is used instead, so you only need it in one place. The other end comes from the booking's venue. Where neither fits, press **Postcodes** on the claim and type them. **Shift** on the sheet is typed on each claim: press **Shift** on the claim.

Freelancers' invoices sent to project.invoices@ are read as they arrive, including any **expense lines** on them (train fares, mileage, parking and so on).

1. Open the invoice in **Emailed invoices**. With **Purchase order** or **Freelancer** chosen, **Expenses on this invoice** lists each line and what we pay for it. They're paid what they invoiced. Mileage is still charged to the client at the Hub's rate (55p a mile), so if their invoice uses a different rate, both figures are shown in amber.
2. File it on their PO (or their booking) as usual. The **fee stays on the PO**: in **Purchase orders**, each invoice shows its net, the fee and the expenses, and the fee is what counts against the PO (it should match the PO).
3. The **expenses go to Crew expenses**, waiting to be checked, marked as paid on this invoice, with the invoice as the receipt. A line that matches a claim they'd already sent is linked to that claim, not added twice.

Invoices that came in before expense lines were read have a **Read the expense lines** button.

## Production Expenses

This tab gathers spend on productions that may need recharging to the client:

- **PSG Expenses**: budget items marked as a PSG expense, with committed and spent amounts and whether they have been issued for payment.
- **Rechargeable Haulage**: haulage movements marked rechargeable, with estimated and actual cost.
- **Production Expenses**: expense claims linked to a production.

Filter by production, type or a search word. Tick **Not yet invoiced** to see only what still needs billing. To bill them, use **Money in › Expense recharges**: costs recharged there show their invoice number instead of the **Invoiced** box. Tick the box only for something billed outside the Hub.

Click a PSG expense or haulage row for its details and a link back to the production's budget or logistics. Use the export menu to download the filtered list as a PDF or Excel file.
