---
title: Budget
summary: Budget lines, spend, PSG expenses, reallocations, the PM fee, overspend alerts and exports
section: Productions
order: 5
paths: /productions/*?section=budget
---
## Who sees the budget

By default, clients and freelancers do not see **Budget**. The **PM fee** panel at the top is for PSG staff only.

## The four figures

- **Allocation:** the money each line has, including approved reallocations.
- **PM Budget:** your estimate of what it will cost.
- **Net Cost:** what is committed, such as orders placed.
- **Gross Cost:** what has been invoiced.

Switch between **Detail** and **Summary**. Summary is one table by department with a **Variance** column (allocation less net cost).

## Departments and lines

1. Click **+ Add Department**.
2. Type or pick a **Department**, then add a **Description**, **Nominal Code**, **Overall Allocation (£)** and **Notes**. Click **Add**.

To add another line to a department, use the same button and pick the same department. Drag a department to reorder. Use its **Edit** to rename it, or **Delete** to remove it with all its lines.

Click a line to open its spend. Bars turn orange at 75% and red at 100%.

## Recording spend

Click **+ Spend** on a line. Fill in the description, supplier, phase, **PM Budget (£)**, **Net Cost (£)**, PO number and payment due date. Drop files into **Quotes**, **Purchase Order** and **Invoices**. Invoice details are read from PDFs and images automatically. Gross cost is the total of the invoices. Click **Add Spend**.

To file a supplier invoice without finding the line first, click **Match an invoice** at the top of the tab. The Hub reads it and suggests the line and spend item. See [Matching invoices to budgets](/help/invoice-matching).

Haulage movements linked to a line count towards it. See [Haulage](/help/haulage).

## PSG expenses

Click **+ PSG Expense** for money PSG paid itself. Add the costs, payment date and method, and a **Receipt / Invoice**. Finance recharge it to the client at cost from **Finance › Expense recharges** at its Net Cost (VAT is added on the invoice), unless they leave it out. See [Finance](/help/finance). Each PSG expense shows where it stands: **To recharge**, **Recharged** with the invoice number, **Invoiced** (billed outside the Hub) or **Not recharged**.

## Reallocations

Under **Budget Reallocation**, click **+ New Request**. Choose **Reallocation**, **Additional Spend** or **Saving**. Add a **Title** and reason. Add each budget line and amount (negative for lines losing money). Click **Save as Draft**, then **Submit for Approval**. An admin or the client clicks **Approve** or **Reject**. Approved amounts go into the lines' allocations.

## PM fee

PSG's fee for managing the show, and any weekly retainer. PSG staff can see it; **Finance** set it up and invoice it (from **Finance → Production Management**).

**The PM contract:** Finance press **Upload the contract**. The Hub keeps it with the fee (PSG staff only: it isn't put in the show's documents, which clients and freelancers can open) and reads it: the fee, each payment with what triggers it, and any weekly retainer. These fill in the fee editor with a yellow note listing anything to check, such as a payment with no date or stages that don't add up. Nothing is saved until Finance check it and press **Save**. If the Hub can't read it, type the stages in.

Finance click **+ Add PM fee** (or **Edit**) and enter the fee. **One payment** makes a single stage for the whole fee; **Split 30/40/30** makes a deposit, fit-up and opening. Each stage is **Payable** on a date or on a milestone of the show (fit-up, first preview, opening night, get-out…), with days before or after if the contract says so. A stage on a milestone takes the show's date and moves when the date moves. If the show has no date for it yet, type one; it follows the show once there is one. Add the **Retainer per playing week** if the show has one.

The panel shows what is paid, invoiced and still to invoice. Once Finance have made a stage's invoice, its status comes from the invoice, and its amount can only be changed on the invoice.

## Overspend alerts

A banner lists lines that are **Nearly spent** (90% or more) or **Over**, measured on net cost. When a line or the whole budget first reaches 90% or goes over, PSG staff on the show's team get a Hub notification. If nobody is on the team, the admins get it. Each alert is sent once.

## Exports and the client report

Click **Export** and choose **Export PDF** or **Export Excel**. Choose **Client report (PDF)…** for a client version with department and line totals, variations and rechargeables, but no suppliers or POs. Add an optional covering note and click **Create PDF**.
