---
title: Matching invoices to budgets
summary: Drop in a supplier invoice; the Hub reads it, suggests the show, budget line and spend item, warns about double payment and overspend, and files it
section: Money
order: 4
paths: /finance?tab=match, /finance?tab=emailed
---
## What it's for

Matching invoices saves you finding the right line by hand. Drop in a supplier invoice and the Hub reads it, then suggests where it belongs in a show's budget. You check the suggestion and file it.

There are three places to use it:

- **Finance › Reconciliation › Match to budgets**: for any live show you can see. Use this when you don't know which show the invoice is for.
- **Match an invoice** on a show's **Budget** tab: for that show only.
- **Finance › Money out › Emailed in**: for an invoice that came in by email, choose **Show budget** under **File it as**, then press **Match to a show budget**. The Hub reads the emailed file straight away, with no need to drop it in. Filing it also files the emailed invoice. See [Finance](/help/finance).

It's for PSG staff who can see budgets. Freelancers and clients can't use it.

## Matching an invoice

1. Drop the invoice in, or click **Choose a file**. It can be a PDF or a photo.
2. The Hub reads the invoice. That takes about 15 seconds. It fills in the supplier, invoice number, our PO number, the payment due date, and the net, VAT and gross.
3. Check those details and correct anything it got wrong. It only fills in what the invoice shows, so a blank means the invoice didn't say.
4. Under **Where it goes**, pick one of up to three suggestions. Each shows the show, the budget line, and either the spend item it pays for or **a new spend item**. You also see how sure the Hub is and why. Or choose **Somewhere else** and pick the line and spend item yourself.
5. Click **File the invoice**.

The suggestions only ever use budget lines and spend items that already exist. The Hub never makes up a line.

An invoice that quotes one of our PO numbers always comes first, on the spend item with that PO. Otherwise the Hub weighs:

- the show or venue the invoice names
- the supplier
- what was supplied
- which department usually buys that kind of thing

## What filing does

- The invoice is added to the spend item's **Invoices**, with its number, due date and gross. Tick **Issued for payment** first if it has been.
- The spend item's **Gross Cost** becomes the total of its invoices.
- Its **Net Cost** goes up if the invoices now come to more than was committed. It never goes below what's been invoiced.
- An empty supplier, PO number or payment due date on the spend item is filled in from the invoice.
- With **a new spend item**, give it a name (the Hub suggests one). Its phase comes from the invoice date: before the show starts it's capitalisation, during the run it's running, after the run it's closing.

## Warnings

You're warned before you file if:

- **the invoice number is already filed** for that supplier. This stops it being paid twice. You can still file it again if you mean to.
- **filing it takes the spend item over its PM budget**
- **filing it takes the budget line to 90% or more, or over.** The show's team also gets the usual [overspend alert](/help/budget).

## How well it's doing

**Match to budgets** counts how often the first suggestion had the right budget line, over the last 50 invoices. The aim is 9 in 10. If it often gets one supplier wrong, put that supplier's name on the right spend item. The next time, it will match.

See also [Budget](/help/budget) and [Finance](/help/finance).
