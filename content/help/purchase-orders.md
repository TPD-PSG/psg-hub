---
title: Purchase orders
summary: Raising POs against a show's budget line, Finance approving or sending them back, PSG and TWS kept separate, and crew booking POs
section: Money
order: 5
paths: /finance?tab=pos, /finance
---
## Where they are

Purchase orders are under **Finance › Spending › Purchase orders** (also in the Finance menu). There are two separate lists: **PSG** and **TWS**. Switch between them with the buttons at the top.

Filter the list with **Waiting for Finance**, **Drafts and sent back**, **Approved and ordered**, **Delivered**, **Cancelled** or **All**, and search by PO number, supplier, show or who raised it. Click a PO to see its lines, notes, what's been invoiced against it and its buttons.

## PSG purchase orders

Every PSG purchase order waits for Finance to approve it, whatever it costs. That includes freelancer POs from crew bookings.

1. Press **+ Purchase order**.
2. Pick the **company paying**, the **supplier** (or **Not listed: type it**) and, if it's for a show, the **show**. Leave it as **Overheads / not a show** otherwise.
3. For a show, pick the **Budget line** it's against, or leave it as **Not against a budget line**.
4. Add a line for each thing, with the quantity and the price each, ex VAT. The total adds up as you go.
5. Add any notes for Finance, then press **Send to Finance**, or **Save as draft** to finish later.

Finance get a notification when a PO is waiting for them. POs waiting for you also show on the **Approvals** page. See [Approvals](/help/approvals).

## POs against a budget line

A PO for a show can be against one of the show's budget lines. Pick it when you raise the PO, or later: open the PO and change **Budget line**.

- Once Finance approve the PO (and while it's ordered or delivered), its total shows on that line of the show's [Budget](/help/budget) as a committed cost. The PO says **committed on the show's budget**.
- If the PO is cancelled or taken off the line, the committed cost comes off again. If money has already been spent on it, the row stays with nothing committed, so the spend isn't lost.
- Supplier invoices filed against the PO go to Sage on the budget line's nominal code (shown as **Sage nominal** on the PO), unless the invoice has its own code. Without a budget line they use the supplier's usual code.

## Approving or sending back

Admins and people with the Finance module see **Approve** and **Send back** on a PO that's waiting. Sending back needs a reason. Whoever raised the PO is told either way, and so is the PM of a crew booking. A PO that's been sent back shows the reason; fix it and press **Send to Finance again**.

Once approved, use **Mark ordered** and **Mark delivered** as it goes, or **Cancel PO** if it's no longer needed.

## Downloading a PO

Under the lines, each invoice filed against the PO is listed. For a freelancer's invoice with expenses on it, you see its net, the **fee** (which counts against the PO and should match it) and the **expenses** (which went to Crew expenses). Then the fee invoiced so far and what's left.

Open any PO and press **Download PDF** to save it as a PDF in the paying company's look, to send to the supplier or keep. A PO that isn't approved yet is marked as not for ordering.

## TWS purchase orders

The Workshop Stoke's POs are listed on the **TWS** side but raised in the TWS space, under **Materials**. TWS keep their own approval limit: a PO at or under it is approved straight away, and one over it waits for Finance here. See [Materials and stock](/help/materials-and-stock).

## Crew booking POs

On a crew booking, tick freelancers under **Send** and press **Send for PO** to ask Finance for their PO before you confirm them. The booking shows **PO waiting for Finance**, then **PO approved: ready to confirm** (or **PO sent back** with the reason). Then send them as confirmed.

Confirming a freelancer without an approved PO asks you to check first; their PO goes to Finance either way. If their days change, the PO changes to match and goes back to Finance. If they're let go, it's cancelled. Each day is paid at the freelancer's own rate, or the rate card's pay for the role. On a crew job from a quote, each day is paid as its **× days** on the quote (0.5 a half day, 1 a day, 1.5 a day and a half), whatever the hours. Otherwise it goes by the booked hours: 6 hours or less is a half day, up to 12 a day, over 12 a day and a half.

These POs follow the booking, so change the person or their days there, not on the PO.

To stop one, open it and press **Cancel PO** (not once they've invoiced against it). It stays cancelled even if the booking changes. To bring it back, press **Bring it back** on the PO, or send them for a PO again from the booking: it's worked out again from their days and goes to Finance.

A freelancer sees their PO in the crew app, and can send their invoice against it, only once Finance has approved it.
