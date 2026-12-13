# Finance › Projections + purchase tests — plan (12 Dec 2026)

Moves the company projections workbooks (Finance OneDrive `060 Forecasts/<COMPANY>/V*/YE 31st March YY/…Projections…xlsx`)
into the Hub, then adds "what if we buy X" tests on top.

## Toby's answers (12 Dec 2026)
- Projections live in the Hub; purchase tests run against them (not against the 13-week Cash flow).
- **Weekly cash, monthly P&L**, like the workbook: cash typed or worked out by week (w/c Monday), P&L adds weeks into calendar months, income shown ex VAT.
- **Import the latest version of each workbook** (PSG Ltd V8 for YE 27/28/29 + V7 for YE 26; The Workshop Stoke V2 folder for YE 26–29).
- **Staff plan in the Hub**: roles + pay + months paid; only people with a separate **See salaries** tick can open it; others see wage/NI/pension totals only.
- **Hub figures offered, not forced**: next to each line the Hub shows what it already knows (PM fee stages, sales + repeating invoices, hires, weighted pipeline, purchase invoices + POs, Cash flow regular items, real Wise balance) with a "Use these" button.
- Access: **admins + anyone with a new Projections tick** (for the Finance Manager). Not all Finance staff.
- Purchase tests: **all at once, deposit + balance, monthly finance (deposit then £Y × N months), VAT back at the next VAT quarter**. Both **saved ideas** (named, switch on/off, compare) and a **quick test** (nothing saved). Warning when the lowest cash point goes below a level (default £0).

- **Staff NI + pension worked out automatically** (12 Dec): employer NI 15% above £5,000 a year (rates in one settings box, editable each April); **pension 3.5% of the whole salary**; per-person override. **Employment Allowance** (£10,500/yr) taken off employer NI from April until used, **each employing company separately** (a tick per company — told Toby HMRC usually allows only one per connected group, worth checking with the accountant). Imported NI/pension figures are replaced by the worked-out ones (old workbook rows used the pre-April-2025 13.8% over £9,100).

- **P&L worked out completely from the weekly cash lines, counted when paid** (like the workbook): receipts ÷ VAT, payments ex VAT, staff plan, depreciation only when switched on.
- **Balance sheet worked out too, from last year end** (12 Dec): each company's year-end figures entered once (typed or a Sage trial balance CSV); Hub works out debtors + creditors (unpaid invoices rolled forward on payment days), VAT owed (quarterly VAT), corporation tax (profit × 25% / small-profits rate, paid 9 months after year end), loans (start − repayment lines + new loan lines), fixed assets (start + purchases − depreciation), reserves (b/f + profit − dividends). Stock typed. Any figure can be typed over. Goes in stage 3.

- **Every line against a Sage code** (12 Dec) from the Hub's NominalCode list; lines may share a code but keep their own name; investments/loans/VAT/CT use balance-sheet codes (0020/0030/0040/0050, 2300, 2310, 2202, 2110); purchase-test ideas pick a code too (+ depreciation code 8001–8004). The workbook's income codes are OLD (4100 PM → Sage 4000; 4110 → 4001; 4150 → 4008; 4160 → 4007; 4200/4210 → 4002/4003; 4400 → 4051; 4420 → 4050; 4500 → 4009; 4601 → 4010) and its cost lines have no codes: the importer suggests a code per line, Toby confirms, choices remembered.
- **Production Solutions Group Ltd includes Rental/Crew and PSG Apps** (12 Dec; they share its bank, `bankWithId`): one projection, one balance sheet, but each line tagged to a part (PSG / Rental/Crew / PSG Apps = the Hub entities) so the P&L splits by part; Hub figures offered from all three.
- **P&L monthly** (Apr–Mar + year), with a part-of-business switch.
- Mockup (made-up figures): https://claude.ai/artifact/DrFcHwxVuUEtJE9hVV99n8 — boards: Cash, P&L, Staff plan, Purchase tests, Import + Sage matching, Settings + starting balances.

## What the workbook holds (layout the importer reads)
- **Cashflow** tab: row 12 = week-commencing dates (cols G…BG, 53 weeks), rows 2–9 = per-week notes for each income type (show names). Lines in col B (nominal code in col A for income):
  Receipts (4100–4601 income codes) · Other receipts (grant, bank loan, RCF, VAT rebate, MediaLease, Theatre Tax Relief, refunds, property deposit return) ·
  Payments: Investments (equipment, vehicles, office, warehouse, workshop, building improvements, acquisitions) · Taxes (corporation tax, VAT) · Debt servicing (MediaLease, RCF, bank loan) · Cost of goods (some as % of income, e.g. staffing/crewing = income ÷1.2 × 94%; sales/storage COG = 90%) · Operational costs (~50 lines).
  Rows 140–144 surplus, opening, closing. BK/BL = VAT earned/spent/payable (year totals only).
- **P&L** tab: monthly; each month sums 4–5 Cashflow weeks; income ÷1.2.
- **Balance sheet** tab: one year-end column; cash from Cashflow, profit from P&L, the rest typed.
- **Staff Salaries** tab: role, name, employing company, office, salary, NIC, pension, then Wages/NIC/Pension per month (Apr–Mar); row 85 headcount.
- Hidden "Notes & queries" tab is an old template note — ignored.

## Things noticed in the workbook (told Toby)
Opening cash is £0 (Hub will start from the real/typed balance) · V8 income mostly £0 · VAT only as a year total (Hub works out quarterly VAT payments) · balance sheet check cell not zero · property deposits sit in P&L · PM row has a check against PM salaries + half CEO (purpose asked).

## Defaults chosen (Toby can change)
- Financial year April–March; up to 4 years per company; group view adds companies up (shared bank accounts follow Cash flow's rule).
- Versions: each import or "Save as new version" keeps a copy (V1, V2…); compare any two.
- Line kinds: typed per week · "£X every week/month/quarter/year from…to…" · "% of another line (ex VAT)".
- VAT: lines marked "with VAT" (20%) or not; VAT payable worked out per quarter and paid one month + 7 days after quarter end (quarter months set per company).
- Capital purchases in the P&L: optional depreciation, straight line over N years (default off → P&L unchanged, cash only).

## Stages
1. **Data + import** (built + pushed 2ae0533c, 13 Dec 2026) — tables (projection, version, line, weekly amounts, notes, staff rows), Projections + See salaries ticks, workbook importer (upload .xlsx, preview, import), tests with ZZ Example data.
2. **Projections tab: cash view** (built + pushed fc9a3afd, 13 Dec 2026) — company + year + version pickers, weekly grid grouped like the workbook, edit cells/lines, line rules (repeat, % of), opening balance, VAT quarters, group view.
3. **P&L + balance sheet views** (built + pushed 4ddc2b8b, 13 Dec 2026) — monthly P&L from weeks, balance sheet year-end, export to Excel/PDF.
4. **Staff plan** (built + pushed 8eaff644, 13 Dec 2026) — roles, company, pay, NI, pension, start/leave months → wages/NI/pension lines; salaries hidden without the tick.
5. **Hub figures offered** (built + pushed c4131e8b, 13 Dec 2026) — per line, what the Hub knows for the same weeks, "Use these"; real Wise balance as opening.
6. **Purchase tests** (built + pushed cbf7e669, 13 Dec 2026) — saved ideas + quick test, four ways to pay, VAT back, optional depreciation, compare chart/table, lowest-point warning.
7. **Versions compare + help + What's new** (built 13 Dec 2026) (help/notes also added per stage).

## Stage 2 notes (13 Dec 2026)
- Edits change the open version; "Save as new version" copies it (lines, rules, staff, notes, settings; percentage lines re-pointed at the copy's own lines).
- Rules: repeat (week / month = first week of the month, i.e. the week whose Thursday is in it — changed in stage 3 to match the P&L / quarter = every 3rd month from the first / once) and percent of other lines (÷1.2 first for VAT-able lines when ticked). Loops refused; a line others are worked out from can't be deleted. Back to typed keeps the rule's figures.
- VAT worked out per quarter (stagger per company/year: quarters end Mar/Jun/Sep/Dec, Jan/Apr/Jul/Oct or Feb/May/Aug/Nov), week counts in the quarter of its Monday, due end of next month + 7 days; VAT owed at the start joins the quarter running when the year begins; typed 2202 tax lines greyed out while on. VAT due after the year shown as "due after the year".
- Group view: each bank-holding company's newest version for the year, lined up by week date.

## Stage 3 notes (13 Dec 2026)
- P&L by Sage code: 4xxx sales, 5–6xxx cost of sales, 7–9xxx overheads; codes below 4000 are balance sheet. Counted when paid, ex VAT; week → month by its Thursday; weeks after the year end (the 53rd) left out of P&L + balance sheet.
- Balance sheet groups by code: 0xxx fixed, 1000–1099 stock, 11xx debtors, 12xx bank (moves to other assets), 13–19xx other assets, 2110 CT, 21xx creditors, 2200–2209 VAT, 2210–2299 payroll, 23–29xx loans, 30xx capital, 31xx+ reserves. Start reserves = balancing figure; cash and VAT at the start come from the version. Start figures per company-year (typed or Sage trial balance CSV/xlsx; P&L codes on the TB go to reserves).
- Year-end stock/debtors/creditors typed → change through the P&L (posted in March). Depreciation off by default (straight line N years from month bought + a year's figure on assets held at the start). CT estimate: 19/25% + marginal relief, limits ÷ (1 + associated companies; default = other Hub companies), depreciation added back, AIA (default on) takes purchases off in full; no loss relief.
- Monthly repeats changed to "first week of the month (its Thursday in the month)" so cash and P&L agree.
- Excel download: Cashflow, P&L, Balance sheet sheets (no pay). Download PDF built later (extras, 8c5c390a).

## Stage 4 notes (13 Dec 2026)
- Staff rows: role, name, employer (any Hub company or part), months paid (Apr–Mar), salary, director, own yearly NI / pension. Pay = salary ÷ 12 in paid months. NI: rate × (month's pay − threshold ÷ 12), directors on the year's running total (annual method). Pension: rate × pay. Rates per company-year on Projection.staffRates (defaults 15%, £5,000, 3.5%, £10,500); Employment Allowance tick Projection.eaClaim (default on), used from April until gone.
- Counted = employer is the projection's company or one of its parts (or blank); others greyed out.
- Line rule "staff" {kind wages|ni|pension, who all|part, later}: paid in the month's last week (Thursday rule); "later" (NI/pension only) = week holding the 22nd of the next month (March's falls outside the year). NI lines share the allowance in proportion to their NI. "Link lines" guesses wages/NI/pension lines by name.
- Editing people needs edit access + See salaries; others see roles, months and the company's monthly totals only. No pay in the Excel file.
- Pay review from 1 April built later (extras, e1bdc446): a % for the year, or a person's own salary from 1 April. A rise part-way through the year still needs a second row from that month.

## Stage 5 notes (13 Dec 2026)
- Sources = Cash flow's lines (cashFlowLines, to the projection's last day) + weighted pipeline (open Opportunity with value + closeDate: value × weightPct × 1.2, date = close + 30 days), grouped "group|partId" over the company's members. Items with no company are left out and counted. Overdue → this week; before this week → this week; after the last week → dropped. Only from this week on (a finished year offers nothing).
- "Use these" (POST versions/[id]/hub): replaces the line's weeks from this week (earlier kept; a rule line becomes typed), sets ProjectionLine.hubSource (one line per source; moving it clears the old). Copy keeps hubSource. No automatic refresh: the panel shows green (agrees) / amber (differs) per remembered line.
- Bank: BankBalance rows for the company's members. Within 7 days of the first week → "Use as cash at the start"; latest balance during the year vs grid.opening of its week → "Line the start up with the bank" (openingBalance += difference).
- Actual figures against the projection built later (extras, 518f8fcc): Hub records + Wise, not Sage reports.

## Stage 6 notes (13 Dec 2026)
- Purchase tests tab per version (ProjectionIdea: name, fixed-asset 0xxx code, part, price ex VAT, VAT on top, VAT back, way, weeks, depreciation years, on, appliedAt). Ways: all at once; deposit % then the balance in a chosen week; finance = deposit, then £Y a month for N months from a chosen week (monthly = first week of the month, Thursday rule; payments after the year counted apart).
- VAT: 20% with each payment; on finance all the VAT goes with the deposit (as hire purchase usually works), monthly payments have none. VAT back in the version's VAT quarter payment (quarter of the paying week, due a month and 7 days after it ends); past the year it's counted apart. Test lines carry their own VAT so the version's worked-out VAT isn't touched.
- "With the ideas" = the version plus every switched-on idea not yet added; each idea also shown alone (cash out this year / after, lowest point, year end, finance cost = payments − price, depreciation for the rest of the year it's bought). Quick test = GET ?try=… (a look-up, so view-only Finance can try one — proxy.ts blocks view-only POSTs); nothing saved.
- Warn level per version (ProjectionVersion.warnBelow, default £0): red warning + dashed line on the chart.
- "Add to the projection": purchase line on its code (with VAT; the version's VAT engine claims it back when VAT is worked out, else a typed "VAT back" line on 2202); on finance also "finance" coming in (other in, 2310 Hire Purchase) and the monthly payments (debt, 2310). The idea stays, marked "In the projection". Save as new version copies ideas + warn level.
- Chart colours checked for the dark card (blue #338ced as it is, orange #e76624 with the ideas).

## Stage 7 notes (13 Dec 2026)
- "Compare versions" beside a year with 2+ versions (ProjectionsCompare.tsx; GET /api/finance/projections/compare?a=&b=, both versions of the same projection; view access, no pay).
- Summary per version: opening, money in/out (all weeks), lowest point, cash at the end, P&L net profit and after tax (accountsOf, in-year weeks); difference coloured better/worse.
- Chart (shared WeeklyChart in ProjectionsChart.tsx, also used by Purchase tests): both weekly closings lined up by date (gaps where a version has no week), plus the week they differ most.
- What changed: year totals by section + Sage code + part (no part = the company itself), line names listed, worked-out VAT as its own 2202 row, replaced VAT lines left out; changed rows first, biggest change first.
- All 7 stages built and pushed (afddb13c).

## Extras: Toby's answers (13 Dec 2026)
- **PDF** of a version: cash by month, P&L, balance sheet and the weekly cash grid (landscape pages). No pay.
- **Pay review**: reviews are on 1 April (the first month of each projection year). Staff plan setting "Pay review from 1 April: +X%" (default 0%) plus a new salary per person where it differs; salaries typed/imported stay as last year's and the plan pays the reviewed figure all year; NI and pension follow.
- **Actuals vs projection**: real figures from Hub records (paid sales + purchase invoices, expenses, crew pay — already on Sage codes) and the Wise feed (real bank balance). Shown side by side with the projection (projected, actual, difference) for past weeks; the cash line runs from the real bank balance from this week on. Nothing replaced.
- Order: PDF → pay review → actuals.

## Extras: PDF notes (13 Dec 2026)
- GET versions/[id]/pdf (opens inline, new tab). lib/projectionsPdfFor.ts assembles; lib/projectionsPdf.ts draws (jsPDF, landscape A4, Helvetica, brackets for negatives in red, header + page numbers, header row repeats on new pages). lib/projectionsMonthly.ts adds weeks up by month (Thursday rule, 53rd week left out).
- Pages: summary (in-year money in/out, lowest point, year-end cash, cash after an extra week, profit), cash by month, P&L, balance sheet, weekly cash 13 weeks a page. No pay.

## Extras: pay review notes (13 Dec 2026)
- StaffRates.reviewPct (in Projection.staffRates JSON, −50 to 100, default 0) and ProjectionStaff.reviewedSalary (migration 20261228990000_projections_pay_review). paidSalary = reviewedSalary ?? salary × (1 + review %); wages, NI and pension use it. Copy keeps reviewedSalary. Reviewed pay hidden without See salaries.

## Extras: actual figures notes (13 Dec 2026)
- lib/projectionsActualsCore.ts (pure): pastWeeks, splitByLines, actualsCompare, pastMonths, fromBank. lib/projectionsActuals.ts gathers: BankLine (GBP, the company and its parts, not ignored; coded via matched invoice lines, expense code or its own code) + InvoicePayment (payment/refund, not on credit notes) not covered by a bank line's paymentId. Bank balance: latest per company added up, taken as the start of its week.
- GET versions/[id]/actuals (view-only allowed); "Actual so far" tab (app/finance/ProjectionsActuals.tsx). Read-only. Production expenses only count through the bank feed (they carry no company).

## New Sage codes from inside Projections (13 Dec 2026, Toby: "it needs to allow me to do it on the import")
- POST /api/finance/projections/nominal-codes { code, name } (projection editors): adds to the one NominalCode list; an existing code is returned as it is (a hidden one shown again); renaming/hiding stays on Sage 50 export › Nominal codes.
- app/finance/ProjectionsSageCode.tsx NewSageCode: "+ New Sage code…" in each import line's picker (opens under the line, filled with the workbook's code and the line's name), under the line editor's code and in Purchase tests. Codes must suit the section (codeFits).

## Years following on (13 Dec 2026, Toby: "build it")
- Projection.startSource = "The year before" (FOLLOW in lib/projectionsData.ts; no new column). yearBefore(): same company, a year end 300–430 days earlier, its newest version. loadVersion() then replaces openingBalance, openingVat and startBalances with that version's year-end bs (cash.end, vat end, TYPED_GROUPS ends), worked out each load (chain up to 6 years); followMissing when the year before has no versions.
- PATCH followOn true|false (false freezes today's followed figures into startBalances + every version's opening cash/VAT); typed opening cash / VAT / startBalances refused while following. New later years from an import follow on by themselves. A trial balance upload stops following.
- UI: app/finance/ProjectionsFollow.tsx on the Weekly cash and Balance sheet tabs.

## Group P&L and balance sheet (13 Dec 2026, Toby: "build the group P&L and balance sheet")
- lib/projectionsGroupAccounts.ts (pure): groupPL (rows by Sage code and month across companies; tax = each company's estimate added, afterTax falls back to profit before tax), groupBS (line by line, start and year end, check added), groupSummary (one line per company).
- The group route also sends pl, bs, summary and nominalNames (accountsOf on each company's newest version). Inter-company isn't eliminated (Projection lines don't say who the other side is): an "added up", not consolidated, view.
- UI: app/finance/ProjectionsGroupAccounts.tsx, tabs Weekly cash / P&L / Balance sheet in GroupView.

## Downloads carry the extra tabs (13 Dec 2026, Toby: "yes build it")
- lib/projectionsExtras.ts: actualsTables (by month + by Sage code, cash from the bank), ideasTables (as it is / with ideas / each idea), compareTables (headline + changed Sage codes; ?compare=<id> of the same year, else the version before), as PdfTable rows. sideOf moved here from the compare route.
- PDF: appended after the weekly cash (lib/projectionsPdfFor.ts). Excel: a sheet each (names lose ":"; 31 characters). Compare panel links: version b's export/pdf with ?compare=a. No pay in any.

## From Sage (13 Dec 2026, Toby: "yes build it")
- Projection.sageActuals (JSON, migration 20261229990000_projections_sage_actuals): {file, at, by, from, to, rows, byCode: {code: {"YYYY-MM": debit − credit}}}, shared by the year's versions.
- lib/projectionsSageCore.ts (pure): csvRows (moved from the trial-balance route), readSageActivity (Date + N/C + Debit/Credit or Net; or "N/C: 4000" headings; P&L codes only), sageCompare (whole months to the export's last date; P&L signs; by code incl. depreciation extras, totals, profit by month). lib/projectionsSage.ts sageFor(v).
- POST/DELETE versions/[id]/sage-actuals; actuals GET sends sage; From Sage card (app/finance/ProjectionsSageActuals.tsx); "From Sage: against the P&L" table in both downloads.

## The rest of the module (13 Dec 2026, Toby: "do all of them")
- Migration 20261229990001_projections_main_tax_losses: Projection.mainVersionId (null = newest), ctAuto (default on), lossesBrought, alertDrift (default £10,000; 0 = off); ProjectionLine.otherEntityId.
- Main version: pickMain/MAIN_SELECT in lib/projectionsData.ts, used by the group, yearBefore (follow-on) and the alerts. PATCH {makeMain}; deleting the main clears it.
- Last year's CT: ctPayment in lib/projectionsVersion.ts adds an automatic line (id −1, tax/out/2110, no VAT) for the start's CT owed, in the week holding last year end + 9 months + 1 day; off when ctAuto is off or any 2110 line exists. In the grid, P&L lines, both downloads.
- Losses: profitAndLoss takes lossIn; lossUsed = min(lossIn, taxable), lossOut = lossIn − lossUsed + this year's loss. Follow-on years take the year before's lossOut (can't be typed then).
- Inter-company: a line's otherEntityId (another projection company, not its own); the group route leaves those lines out of the group P&L (plGroup) and lists pairs (interPairs, flags one-sided or unequal). groupRelief: this year's losses against the other companies' profits, largest first (shown, not taken off).
- Monday warning: lib/projectionsAlertsCore.ts (pure check) + lib/projectionsAlerts.ts (main version of the year containing today; cash from the bank balance on when there is one; drift = actual net − projected net so far). Daily job on Mondays, notify kind projections_alert, to everyone with projectionsLevel. GET /api/finance/projections/alerts previews it.

## Reviews, re-forecasts, what if, sign-off, years (13 Dec 2026, Toby: "do all of them" + "we should also have quarterly reviews"; review pack + sign-off, admins sign)
- Migration 20261229990002_projections_signoff_rollin_reviews: ProjectionVersion signedAt/signedById/signedNote, actualWeeks, rolledFromId; ProjectionReview (quarter, figures JSON, summary, actions, notes per "dir|code", signedAt/By, remindedAt).
- Sign-off: PATCH {signOff} admins only; lib/projectionsLock.ts lockCheck(version[, year]) on every changing route (lines, staff, apply idea, hub "Use these", trial balance, version settings, delete). Year-shared keys locked while any version of the year is signed. Signing a following year freezes its start (freezeFollow, now also keeps lossesBrought). GET sends canEdit (false when signed) + mayEdit (copy).
- Roll-in: lib/projectionsRollInCore.ts (pure) + lib/projectionsRollIn.ts (rollPlan, rolled in memory, saveRollIn via lib/projectionsCopy.ts copyVersion, shared with "Save as new version"). cashGrid actualWeeks: a typed 2202 line counts for the real weeks only and the worked-out VAT is dropped there (quarters marked actual). Route versions/[id]/roll-in GET preview, POST {label, to?}.
- What if: lib/projectionsWhatIfCore.ts + lib/projectionsWhatIf.ts (two passes so percentage lines follow), route versions/[id]/what-if, tab app/finance/ProjectionsWhatIf.tsx.
- Years at a glance: /api/finance/projections/years?entityId= (weeks in the year only, so cash at the end = balance sheet = next year's start), app/finance/ProjectionsYears.tsx.
- Quarterly reviews: lib/projectionsReviewCore.ts (quarters, quarterOnly, endedRecently, wrap), lib/projectionsReview.ts (reviewFigures, draftReviews from the daily job, kind projections_review, reviewPdf via buildProjectionPdf title/kind/contents), routes reviews, reviews/[id], reviews/[id]/pdf; app/finance/ProjectionsReviews.tsx.
- components/Dialogs.tsx promptDialog gained `optional` (a blank answer allowed) for the sign-off note.

## Real workbooks, group pack, next 12 months (14 Dec 2026, Toby: "all")
- Real workbooks checked (Finance OneDrive 060 Forecasts, PSG V8 YE26–29 + Workshop Stoke V2 YE26–29): the Hub reads every line, and each week's money in less out matches the workbook's own surplus row to the pound. Balance sheets balance.
- Found: PSG YE28/YE29 workbooks keep YE27-ish week dates (YE29's start on a Friday) → lib/projectionsCore.ts readWorkbook now starts the weeks on yearFirstMonday(yearEnd) and returns datesMoved; the import preview says so. Preview also warns when the workbook names a different company from the one chosen. Workshop Stoke V2 YE26/28/29 files are PSG Ltd workbooks (YE29 byte-identical to PSG V1's): told Toby.
- The workbook's own P&L tab doesn't agree with its Cashflow tab (P&L-only rows such as bank loan interest and rent, rows missing some months, VAT left in some costs, pay from a different source), so it isn't the yardstick: the Hub's P&L follows the cash lines as agreed. Two questions put to Toby: the last week of March (w/c 29 Mar 2027 holds the March payroll; the Thursday rule puts it in the next year) and loan interest (repayments on a loan code all reduce the loan, so no interest reaches the P&L).
- Group review pack: lib/projectionsGroup.ts groupYear (moved out of the group route), lib/projectionsGroupPack.ts, GET /api/finance/projections/group/pack?yearEnd=&quarter= (ended quarters only), buttons on Whole group. cashAt/lowestAfter in lib/projectionsReviewCore.ts.
- Next 12 months: lib/projectionsRollingCore.ts (rolling, addRolling, mondayOf; each week from the year it counts in, jumps where a year doesn't follow on, stopsAfter), lib/projectionsRolling.ts, GET /api/finance/projections/rolling?entityId=<id>|all, app/finance/ProjectionsRolling.tsx.

## Payday Friday and loan interest (14 Dec 2026, Toby: "payroll is paid on the final Friday of the month"; "Yes, add a rate")
- Week → month is now by the week's Friday everywhere (P&L monthOfWeek, weeksInYear, staff pay weeks, monthly repeats, actuals by month, rolling months, idea depreciation). A month's last week holds its last Friday (payday). The year's first week still counts in April.
- ProjectionLine.loanRate / loanOwed (migration 20261231990200). Only on a debt-section money-out line on 23xx (isLoanLine). loanSplit (projectionsPL): interest builds weekly at rate ÷ 52 on what's owed; a repayment pays built-up interest first, rest is capital. accountsOf splits the line into capital (moves 23xx) + a 7903 P&L line (no VAT); `loans` summary returned (owed start/end, interest, capital, unpaid). Balance sheet tab lists them. Copied with a version.
- Since done (same day): uncovered interest is added to the loan in the last in-year week (P&L too); a following-on year's loan line with blank boxes takes last year's matching line (same code + name, else the only one on that code) rate and year-end owed (LoadedVersion.loanCarry).

## Counted when earned (14 Dec 2026, Toby: "all")
- ProjectionVersion.debtorDays / creditorDays (migration 20261231990300), saved via the version PATCH (0–180 or null), copied with a version.
- earnedLines (projectionsPL): income 4xxx moves earlier by round(debtorDays/7) weeks; 5000–6999 and 7100–7899 by creditor weeks; 70xx, 79xx, 8xxx+, tax and staff-plan lines don't move. Last k weeks use their own week (steady trade). Reconciliation per side: paid, earlier (first k weeks, last year's work), later (last k weeks, paid next year), earned. Ex VAT.
- accountsOf returns `earned` (whole company only): profitAndLoss on the moved lines, typed year-end stock kept, typed debtors/creditors left out. P&L tab: Counted when paid / when earned toggle + days + table + a check against start debtors. PDF adds the earned P&L when set.

