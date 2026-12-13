# Finance: your to-do list

Things only you (or Finance) can do, for the finance features built 13 Dec 2026.

## Wise bank feed (Reconciliation › Bank (Wise))

1. In the Hub, as an admin, open Finance › Reconciliation › Bank (Wise) and press **Make the key**.
2. Open **The Hub's public key for Wise** on that page and press **Copy**.
3. In Wise (the business account): Settings › API tokens › **Manage public keys** › add the key you copied.
4. In Wise: Settings › API tokens › **Add new token**, with **Read only** access. Copy the token.
5. In Railway (psg-hub service › Variables), add one variable:
   - name: `WISE_API_TOKEN`
   - value: the token from step 4
6. Railway restarts the Hub. Back on Bank (Wise), press **Check Wise now**: the last 14 days of money in should appear.

If Wise has more than one business profile, the Hub uses the first business one. To pick another, add a Railway variable `WISE_PROFILE_ID` with its number.

## Sage

- When you first use **Payments from Sage**, export a customer receipts report from Sage 50 as CSV and upload it: check the columns the Hub picked are right before pressing Record.
- Write-offs use nominal code **8100** (Bad Debt Write Off). If PSG uses another, change it under Sage 50 export › Sage codes and nominal list.

## Projections (Finance › Reports & Sage › Projections)

1. **Who can open it:** in Admin › Users, tick **Projections** for the Finance Manager (admins can already open it). Tick **See salaries** only for people who should see each person's pay; everyone else sees the staff totals.
2. **Import the workbooks:** press **Import a workbook** and upload the latest of each, from the Finance OneDrive `060 Forecasts` folder: PSG Ltd V8 (years to March 2027, 2028 and 2029) and V7 (year to March 2026); The Workshop Stoke V2 (years to March 2026 to 2029). Check the Sage code for each line (choose **+ New Sage code…** for any code not on the list yet) before importing.
3. **Starting figures:** for each company's first year, open the version's **Balance sheet** tab and upload Sage's trial balance at the last year end as a CSV (or type the figures). Set **Cash at the start** on the weekly cash, or press the bank button under **What the Hub knows**.
4. **Each April:** check the staff plan's NI, pension and Employment Allowance figures, and set the **Pay review from 1 April**.
5. **Each month (or when you want to check):** export Sage 50's Nominal Activity from the start of the year as a CSV and upload it on a version's Actual so far tab (From Sage). Tell me if Sage's export won't read and I'll fit it to your columns.
