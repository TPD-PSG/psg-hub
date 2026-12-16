---
title: Materials and stock
summary: Stock items, reorder levels, purchase orders and booking materials out to builds
section: The Workshop Stoke
order: 6
paths: /spaces/*/materials
---
## What this page is for

**Materials & kit** holds the workshop's stock and purchase orders (POs). Any PSG staff member can use it, and sees stock and PO costs.

Freelancers do not see it unless an admin ticks **Can use Materials & kit** for them in **Admin › Users**. They can then add and change stock, book it in and out, scan out to a build, count in stock takes and print labels. They do not see purchase orders.

## Stock items

Click **+ Stock item** to add something the workshop keeps. Fill in:

- **Item**, such as 18mm ply
- **Section**: pick one such as Timber, Sheet materials or Paint & finishes, or type a new one
- **Unit**, **In stock now**, **Reorder at**, **£ each (ex VAT)**, **Usual supplier** and **Where it's kept**

Click **Add to stock**. The section buttons above the list show one section at a time, with how many items are low in each. **+ Add to** by a section heading adds an item straight into that section. **Edit** changes an item, and **Remove** takes it off the list (its history is kept).

### Bringing stock in from Flex

Workshop managers and admins see **Import from Flex** at the top of Materials & kit. Export the inventory from Flex as a CSV, then choose it. You see a dry run first: what's new, what's already here, anything to check and anything left out. Nothing changes until you press **Import**.

- Each Flex item becomes a stock item, in a section named after its Flex group (such as Sheet Wood, Steel or Screws).
- Flex's cost becomes **£ each**, and what Flex says you own becomes the stock level, logged as opening stock.
- Items already here are matched on their name. They keep their stock level; only a missing section or cost is filled in.
- Virtual and discontinued Flex items are left out.
- Each item keeps its Flex barcode, so importing the same file again changes nothing.

Set reorder levels, suppliers and where things are kept afterwards.

## Reorder levels

When an item falls to its **Reorder at** level, it shows **Low · reorder** and appears in the yellow **Below reorder level** bar and on the space home page. Click **Order more** on an item, or its name in the yellow bar, to start a PO already filled in for it.

## Moving stock

Each item has three buttons:

- **Book out to a build**: takes the quantity out of stock and charges it to the build you pick
- **Return**: puts unused stock back, optionally from a build
- **Count**: sets the level to what you counted

**Recent changes** shows an item's history. You can also book out from a [build's page](/help/build-jobs).

## Codes and QR labels

Every stock item has a code, shown as **#01140** next to its name. Items from Flex keep their Flex number; anything added in the Hub gets the next number. Each label has the QR code, the item's name and code, its section and the company logo. Stick them on the shelf or bin.

Click **QR labels** at the top to print labels for everything, or **QR labels** by a section heading for just that section.

## Print labels for some items

On **Materials & kit**:

1. Tick the box next to each item you want, or click **Tick all** by a section heading to tick the whole section.
2. The top button changes to **Print 3 ticked labels** (or however many). Click it.
3. **Clear ticks** starts again.

You can also pick on the labels page itself. Open **Pick which labels to print**, find items by name or code, tick them (or **Tick all shown**), then click **Show just the 3 ticked** (it shows how many you ticked). **Show all labels again** goes back to the full list.

## Choose the label sheet

The labels page has two sheet buttons:

- **Plain A4 (8 to a sheet)**
- **Avery L6011 (27 to a sheet)**: heavy-duty silver labels, for a laser printer. Print at 100% with no margins.

Already used some labels on an Avery sheet? Put how many in **Labels already used on the sheet** and click **Start after them**. The Hub leaves those spaces blank so the sheet can go through again.

Click **Print labels** when the page looks right.

## Scanning out to a build

1. Click **Scan out to a build**, or **Scan out** in **Materials & purchase orders** on a build's page (the build is picked for you).
2. Pick the **Build**, and **Out to the build** (or **Back in from it** to return things).
3. Scan each item's QR label with a handheld scanner, or press **Use camera** to scan with your phone. You can also type a code or part of a name. Scanning the same label again adds one more.
4. Check the quantities and press **Book out**. Stock comes off the shelf and goes on the build's costs. If anything is more than is in stock, nothing is booked out.

## Stock take

1. Click **Stock take**. Under **What to count**, press **Everything** or one section's button, then press **Start counting**. Only one stock take runs at a time; if one is going, click **Carry on counting**.
2. Scan each item's label (or find it by name) and put what's there. The Hub shows what it expects next to it, and anyone on the team can count. Press Enter after a number to go back to scanning.
3. After a scan the page jumps down to the item. Press **↑ Scan next** (bottom right) to get back to the scan box.
4. Use **To count**, **Counted**, **Differences** and **All**, and the section buttons, to see what's left.
5. When the counting's done, press **Send for checking**. Whoever finishes stock takes is told, and it's on their **Approvals** page.
6. They press **Check the differences** under **Check and finish**, untick any they don't want to accept, and press **Finish and change** (the number of levels). Only the ticked levels change, each by the difference found, so anything booked out since it was counted still counts. Items nobody counted stay as they are.

Each change shows in the item's **Recent changes** as "Stock take 1", "Stock take 2" and so on. Whoever finishes stock takes can also press **Cancel the stock take**, which changes nothing. Past stock takes are listed on the **Stock take** page.

## Raising a purchase order

1. Click **+ Raise PO**, or **Raise PO** on a build's page.
2. Pick a **Supplier**, or type a name if it is not in the list.
3. Under **For build**, pick the build, or leave it as **Workshop stock (no build)**.
4. Add lines. Link a line to a **Stock item** if it is going into stock.
5. Add any notes, then click **Submit** or **Save draft**.

A PO at or under the approval limit (£250 ex VAT unless an admin changes it with **change** next to **Approval over**) is approved straight away. Over the limit, the button says **Submit for approval**, and the PO waits for approval. They click **Approve**, or **Send back** with a reason.

**Who approves TWS materials.** An admin names who approves on the Materials page (**name who approves**, under Purchase orders). Once they're named, only those people are told about a TWS materials PO over the limit, only they can approve it or send it back, and only they finish stock takes. Until anyone is named, POs go to admins and Finance, and workshop managers finish stock takes.

## Ordering and delivery

- **PDF for supplier** downloads the PO to send. Drafts and POs not yet approved are marked "not for ordering".
- **Mark ordered** once it is placed.
- **Mark delivered** when it arrives. Lines linked to stock items are added to stock.
- Admins and Finance can tick **Entered in Sage** on delivered POs.
- **Cancel PO** stops one that is not needed. **Delete draft** removes a draft.

Filter the list with **Open**, **Awaiting approval**, **Delivered** or **All**.

Delivered POs and stock booked out to a build count towards that build's actual cost.
