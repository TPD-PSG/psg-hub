# Production expenses recharged to the client

Toby's answers, 12 Dec 2026:

- **Which costs:** all three kinds PSG pays on a show: PSG expenses on the Budget tab, haulage ticked
  "Rechargeable to client", and staff expense claims linked to the show.
- **Recharged by default:** every cost is, unless Finance leave it out.
- **No markup:** net cost, VAT 20% on the invoice.
- **How often:** whenever Finance choose.
- **Layout:** one draft invoice per show each time, a line per cost.
- **Attachments:** none.
- **Sage code:** 4906 Rechargable Expenses on every line (Finance can change it on the draft).
- **Old ticks:** costs ticked "Invoiced to client" count as billed outside the Hub.

## Stages

1. **Rules, links and invoices** (done): `recharge` and `rechargeInvoiceId` on PSG expenses and claims,
   `rechargeInvoiceId` on haulage (its own tick decides). Rules in `lib/rechargeCore.ts` (ready, not ready
   and why, invoiced, outside the Hub, left out; the invoice lines). `lib/recharge.ts` lists and makes the
   drafts, linking each cost only while it's free. `app/api/finance/recharges`: Finance only, company limits.
2. **Finance tab and lists** (done): Finance › Money in › Expense recharges (`app/finance/RechargeTab.tsx`).
   Spending › Production expenses shows the invoice number in place of the hand tick; the client budget
   report leaves recharged haulage out of "to be invoiced". Help, What's new, `tests/expense-recharge.test.mjs`.

Ready means: a PSG expense with money spent, haulage with its actual cost, a claim approved or paid.
Deleting or voiding the draft frees its costs.
