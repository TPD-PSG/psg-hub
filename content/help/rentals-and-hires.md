---
title: Rentals & Crew: kit, hires and availability
summary: Rental kit with a barcode on every unit, packages, hires and their prices, quote PDFs, invoicing and availability
section: Rentals & Crew
order: 1
paths: /spaces/*/kit, /spaces/*/hires, /spaces/*/availability, /spaces/*/packages, /spaces/*/warehouse, /spaces/*/crew, /spaces/*/rates, /my-hires
---
## What this space is for

The **Rentals & Crew** space is where PSG's rental kit and hires live, as the Hub takes over from Flex. It's part of PSG, so it wears PSG's own look: the PSG logo and the Hub's navy, on screen, on its PDFs and on clients' Hires pages. It is for PSG staff. Freelancers don't see the kit, hires or prices.

The space's menu has:

- **Home**: what goes out this week, what's out now, open quotes and kit in repair.
- **Hires**: every quote and hire.
- **Availability**: how many of each product are free, day by day.
- **Warehouse**: prep hires by scanning their kit out, and check it back in.
- **Kit**: every product and every unit.
- **Stock**: places, moving kit and stock counts.
- **Repairs**: kit in repair, and the PAT tests and other inspections every unit needs.
- **Packages**: ready-made groups of kit.
- **Reports**: revenue, margin, kit use and crew.
- **Rate card**: the price list clients see, with a PDF to send out.
- **Weekly offers** and **Friday email**: kit at a % off on the website, and the weekly email to clients.

Under **CREWING** in the same menu are the Hub's crewing pages: **Crew home**, **Crew bookings**, **Crew grid**, **Crew directory**, **Sign-ups**, **Pay rates and IR35** and **Crew expenses**. See [Booking crew on a job](/help/crew-bookings).

An admin makes a company's space a rentals space in **Admin → Settings**, under **Entities and revenue targets**: click **Space** on the company's row and choose **Rentals & Crew** under **Kind of space** (see [Hub settings](/help/hub-settings)).

## Kit: products and units

A **product** is a kind of thing you hire out, such as a Robe MegaPointe or a 16A 10m cable. A **unit** is one physical item. **Every unit has its own barcode, cables included**, so the Hub always knows exactly which item went where.

Click **+ Add product** and fill in:

- **Name**, **category** (Lighting, Sound, Cable and so on, or your own), make and model.
- **Folder** (optional): folders inside the category, like Flex, such as Moving heads, or Moving heads / Spots for a folder inside a folder. The Kit page lists every category and folder down the left: click one to see its kit, or search to look through all of it.
- **Day rate** and **week rate** (ex VAT), **replacement cost**, **weight** and **power**.
- **Units**: either say **how many**, and each one gets a new barcode (for example RC000001), or type or scan in **the barcodes already on the stickers**, one per line. Use the second way for kit that already has Flex barcodes.

**Bringing kit in from Flex.** On the Kit page, press **Import from Flex** and choose Flex's **Inventory Count** report saved as a PDF. The Hub lists every product in it under its category, with Flex's folders inside (for example Cable › Power Cable › 13A), and makes those categories and folders for you. Tick the products to bring in: a whole category at once, or one by one. Workshop materials, workshop tools, office kit and storage containers start unticked, and **Untick everything with a count of 0** clears the products Flex has none of. Each unit keeps its Flex barcode, serial number, purchase date and cost, so the stickers already on the kit still scan. Kit that Flex counts without a barcode for each one gets new Hub barcodes, ready for labels. Nothing is added until you press **Import**. Importing the same PDF again adds only what's new. Hire prices aren't in Flex's report, so add day and week rates on each product after.

Click a product to see its units. For each unit you can set:

- **Status**: Available, In repair, Lost or Retired. Only available units count towards what can go out.
- **Serial** number and **place**: pick the bay or shelf it lives in (see **Stock: places and counts**).
- **Case**: the barcode of the case it's packed in.

To add more units later, use **Add units** at the bottom of the product. Delete a unit only if it was added by mistake. For real kit that's gone, mark it **Lost** or **Retired** so its history stays.

## Cases

Tick **This is a case or rack** on a product (for example "MegaPointe 2-way case"). Its units can then hold other units: type the case's barcode into a unit's **Case** box. A case lists what's packed in it. A case can't be packed inside itself, or inside something packed in it.

## Accessories

Accessories are other kit that always goes out with a product, for example a clamp and a safety bond with every moving light. Each accessory is a product in **Kit** in its own right.

To set them, open the product on **Kit** and use its **Accessories** box: pick the accessory and say how many go with each unit. Click **Remove** to take one off.

On a hire, adding the product adds its accessories under it by themselves, free, marked with the product they go with. Change the product's quantity and its accessories follow; remove the product and they go too.

## Finding a unit by its barcode

The search box on **Kit** finds products by name. It also takes a barcode: scan it with a handheld scanner (which types the code and presses Enter), or type it and press **Find**. The unit's product opens with that unit highlighted. If a unit is out on a hire, Kit says which one.

## Showing kit on the website

Kit can show on the **Rentals** pages of the PSG website (production-solutions.group/rentals), where people pick dates, see what's free and send a basket for a final price. Only kit you tick shows there; new kit starts unticked.

- **One item:** open it on **Kit**, press **Edit** and tick **Show on the website**. Add a **short spec** and what's **in the box** (one thing per line) while you're there. Then **Add a photo** in its **Website** box (JPEG, PNG or WebP, up to 6 MB).
- **Several at once:** tick them in the kit list (or the box at the top to tick everything shown) and press **Show on website** or **Hide from website**.
- **Website** filter: see only the kit on the website, or only the kit that isn't.

The website shows the day rate, and the week rate if the item has one, as a guide price: a week costs the week rate; kit with no week rate is priced by the day. The office always sets the final price. It shows how many are free for the chosen dates: confirmed and out hires hold kit, quotes don't. Hidden kit can still go on office quotes. The website updates within a minute or so of a change.

### Quote requests from the website

On the website people pick their dates, see what's free, add kit to a **quote basket** and press **Send for a final price**. The basket arrives on **Hires** as a requested quote and the rentals team gets a notification. Its notes start **From the website** (or **Friday offers email**) and give the person's name, email, phone and company, the show and venue, the delivery they chose (collect or timed delivery), the guide price they saw, and anything they wrote. If they ticked **Send me the Friday offers**, the notes say so.

The kit is on the quote at its own rates for those dates, so the quote starts at the price the website showed. Check what's free, add delivery, crew or anything else, set the final price and send it as usual. Nothing is booked until the hire is confirmed.

Website quotes carry a **From the website** tag (and **Friday offers** if they came from the Friday email). The **Needs pricing** filter on Hires lists the ones nobody has sent a price for yet, with how many are late. Each should have its final price within **one working day** (weekends and bank holidays don't count); after that it shows a red **Overdue** tag.

To price one, open it: the blue **From the website** box, just above the buttons at the bottom, shows when it came in, when it's due, and their contact details. Set the final price on each line (the **Each** price), add delivery or anything else, then press **Send final price**. That saves the quote, keeps it as a sent quote version, and emails the client from rentals@production-solutions.group with a link. The link shows the price and your hire terms with no login, and they accept it in one click (their name and a tick for the terms).

When they accept, the hire is **confirmed straight away if the kit is still free**, and you get a notification. If something is now short, it stays a quote marked **Accepted** and the notification tells you what's short, so you can sub-hire or call them before confirming. Changes you make after sending don't show on their link until you send the price again.

## Weekly offers

**Weekly offers** (in the Rentals menu) puts quiet kit on the website at a % off for set hire dates. Offer prices count when a hire goes out on or after the offer's first day and comes back by its last.

Every **Thursday** the Hub drafts an offer for the next 4 weeks, from Friday to the Thursday four weeks later. It's filled with ticked kit that's quiet then. A day counts as quiet when no more than a quarter of the item's units are booked or on quotes. Kit with nothing booked for the whole 4 weeks is suggested at 40% off; kit that's quiet on 3 days in 4 or more at 25%. You're notified when it's ready. Change the suggested discounts, or stop the Thursday draft, under **Suggested discounts** on the same page.

Open the offer to check it. You can:
- remove kit, or search for any kit and add it (kit not ticked for the website won't show there until you tick it in Kit)
- set a % off for each item, or one **% off for all** that covers items without their own (up to 90%)
- change the first and last days
- press **Add the quiet kit for these dates** to top it up after changing the dates

Nothing shows on the website until you press **Approve: show on the website**. Once approved, the offer shows on the Rentals pages with the usual price struck through, on its own **Offers** page and in a band on the Rentals home page. When a visitor's dates sit within the offer, their guide price and basket use the offer price, and their quote arrives in Hires with the % off already on the line (marked **Weekly offer**). The offer is over by itself after its last day. **Back to draft** takes it off the website straight away.

In a quote you build yourself, if any kit is on an approved offer for the hire's dates, a yellow strip says so, with **Apply offer prices** to put the % off on those lines.

## The Friday email

**Friday email** (in the Rentals menu) is the weekly offers email to clients. Every **Thursday** the Hub drafts it for Friday at 11:30, after the weekly offer, and tells the approvers and the rentals team. It has:
- this week's offers (approve the offer in Weekly offers first, or this part is left out)
- **You've hired before**: kit that person hired in the last year that's free over the next 4 weeks
- **Vans already going your way** over the next 4 weeks (see below), with the delivery discount
- what's popular and what's new on the website

The kit, prices and offers are filled in as they stand when it goes. You can change the subject and the opening lines, **preview** it (type a client's email to see it as they will, with their name and their kit) and **Send a test** to yourself or anyone. **Draft this Friday's email** makes one if there isn't one.

Only the people ticked under **Who approves it** can approve it (until you pick some, Hub admins can). Once approved it goes at its time: Friday 11:30, from rentals@, 30 a minute. **Back to draft** or **Cancel it** stops it before then. Untick **Draft it every Thursday** to stop the Thursday draft.

**Who gets it:** anyone who hired from us in the last 12 months (the hire's email and the client's billing email), and anyone who ticked **Send me the Friday offers** on a website basket. Anyone who unsubscribed is left out. The page shows how many it would go to now.

**Unsubscribe:** every email has its own link to a page with one **Unsubscribe** button. It stops only the Friday email: quote and hire emails carry on. Ticking the box on the website again puts them back on.

**Results:** once sent, the page shows how many it went to, opened it (when pictures load, so the real figure is higher) and clicked, and the **quotes from it**: baskets sent from the website within 14 days of clicking a link in the email, with their value and how many are booked. Those quotes are tagged **Friday offers** in Hires.

## Vans already going your way

When a Night Run van is already booked to go somewhere with room to spare, the office ticks **This trip has room for rental kit** (under **Spare space for PSG Rentals**) on that job in Night Run (with a note, say "half a Luton free"). Night Run sends those trips to the Hub, and they show:
- at the bottom of **Weekly offers**, under **Vans already going your way**, with the note and where it's coming from
- on the website's Rentals pages, for the next 6 weeks: the day, the town and the postcode area only (never the client or the job)
- in the Friday email, for the next 4 weeks

In a website basket, a client can pick **Van already going your way** and choose one of the vans that gets there on the hire's first day or up to 3 days before. Their quote arrives in Hires with the van in the notes, for example "Delivery: Van already going your way (Mon 4 Jan: Manchester (M3), 30% off delivery)". There's no delivery price on the website: you price the delivery as usual, less the discount. Set the discount (30% to start) under **% off delivery on these vans** on the Weekly offers page. A trip unticked or cancelled in Night Run comes off the website at Night Run's next update.


## Packages

A package is a group of products you often send out together, such as "Small PA": 4 tops, a desk and 10 cables. Make one on **Packages** with **+ New package**. On a hire, **+ Add a package…** adds all its products as lines, which you can then change for that hire. Changing or deleting a package never changes hires it was already added to.

## Hires

Click **+ New quote** (on the Hires page or the space's home) and choose **Kit hire**, then fill in its name, the client, when the kit **goes out** and when it **comes back**, and (if it's for one of our shows) the production.

For the client, start typing their name in **Client company** and pick them from the matches. Picking them fills in their billing email and billing address for the quote; change them if you need to. If they aren't on the list, choose **+ Add "…" as a new client**, fill in the name, billing email and address, and click **Add client**: they're saved to **Clients** and put on the quote. Leave it as **Not one of our clients yet** if you just want to type a name on the quote.

Add kit from the **Kit** list down the left: it's laid out in folders, like Flex's Inventory panel (each category, then any folders set on the Kit page, such as Lighting › Moving heads › Spots), with a search box at the top. Drag a product or package onto the hire (or onto a section of an event quote) to add one, or press **+** or double-click it. The number beside each product is how many are still free on the hire's dates. You can also type in the search box above the kit ("12 source 4" adds 12).

A hire moves through these steps:

1. **Quote (pencilled).** A new hire starts here. It shows on Availability with a dot but **holds no kit**.
2. **Confirmed.** Click **Confirm hire**. The kit is now held for every day from going out to coming back, including both of those days.
3. **Out**, then **Returned**.

A crew job with no kit on it moves along by itself: it goes to **Out** on its first day and **Done** after its last day. See [A crew job from start to finish](/help/crew-job-start-to-finish).

You can **cancel** a confirmed hire, which frees its kit. Only quotes and cancelled hires can be deleted; anything that went out stays on record. A returned or cancelled hire can be reopened as a quote.

The Hires list has tabs: **Coming up & out**, **Quotes**, **Needs pricing** (website quotes waiting for a price), **To invoice** (finished hires and crew jobs not yet flagged to Finance, however long ago they finished), **Returned / done**, **Cancelled** and **All**.

While you edit a hire, each line shows **how many are free** over its dates, counting every other confirmed hire. If there aren't enough, the line shows **Short**. Confirming a hire that's short stops and tells you what's free; you can **Confirm anyway** if you'll sub-hire the rest. Changing the dates or kit of a confirmed hire is checked the same way.

## Sub-hires

When we're short, hire the rest in from another company. On a saved hire, click **Sub-hire what's short** in the warning (this adds one sub-hire for each short product), or **+ Add a sub-hire** and choose the product, how many, who from and what it costs us.

- A sub-hire covers that much of the hire, so the hire stops being short and confirms normally. It also stops holding that much of our own kit on Availability.
- Move each sub-hire along as it happens: **Needed**, **Ordered**, **Received**, **Sent back**. The Warehouse list shows hires whose sub-hires haven't arrived yet.
- Sub-hired kit isn't on the warehouse pick list: only what comes from our shelves is scanned.

## Prices

Under **Charge by** on the hire, choose how the kit is charged:

- **Week rate** (the start for a new hire): each line costs its week rate for every **week charged**. Weeks charged starts as the days away divided by 7, rounded up (so 1 to 7 days is 1 week). Type over it to charge a different number of weeks.
- **Day rate**: each line costs its day rate for every **day charged**. **Days charged** starts as every day the kit is away. Type a smaller number to charge fewer days, for example 1 day for a weekend hire.

A product with no week rate is charged by the day, and one with no day rate by the week. Each line also has its own **Week** or **Day** box, to charge that line differently from the rest. Each line shows how it's charged, for example **Week rate £255.00 × 1 week**, and the PDF says the same, like Flex ("1 week at £255.00/week"). Hires made before this was added keep their old way: full weeks at the week rate, then the days left over at the day rate (**Weeks, then days**).

- **£ each** on a line: type your own price per unit for the whole hire, instead of the rates.
- **% off** on a line takes a discount off that line.
- **Hire discount %** comes off all the kit (not other charges).
- **Other charges**: anything that isn't kit, such as delivery and collection, a technician's day or damage. Charges can still be added after a hire comes back.
- **VAT %** is 20 unless you change it.

The totals under the lines update as you type: kit, discounts, other charges, subtotal, VAT and total. Each hire's value (before VAT) also shows in the hire list.

Each charge also has a **costs us** box: what it costs PSG each, such as the crew's pay or the fuel. It's never shown to the client. Under the totals, **Costs us** adds up those costs, booked crew's pay and sub-hire costs, and **Margin** is what's left, in pounds and as a percentage. Our own kit has no cost, so its hire price counts in full.

## Event quotes: a hire in sections

For a bigger job, split the quote into **sections**. Press **+ New quote** and choose **Event quote**, or press **Split into sections** on any hire. Name each section however suits the job: an area (Main stage, Lobby, External), a department (Lighting, Sound), a day, or anything else.

- Each section has its own **kit** (products and packages, with what's free) and its own **charges** (crew, transport, fees, expenses), each with what it costs us.
- A section uses the hire's dates unless you tick **Its own dates**. Its kit is then held only on those days and charged for them; **Days charged** can be set lower. Its dates must sit inside the hire's dates.
- Under each section: its **total**, what it **costs us**, its **margin** and the **weight** of its kit (from each product's weight). The table under the totals compares every section.
- **↑ ↓** reorder sections; **Remove section** takes it off with everything in it.
- **Crew jobs** and **sub-hires** can each be put in a section, so their charge and cost count there. A crew job left in no section shows under **Not in a section**.
- The **Hire discount %** comes off every section's kit, shared in proportion.
- On the PDF, each section is a heading with a subtotal (its dates shown when it has its own). Under **On the quote**, choose **On the PDF: One price for each section** to show the client each section's price without the lines.
- Confirming checks what's free day by day, so two sections on different days can share the same kit.
- Event quotes show as **Event · N sections** in the hire list. Clients see the sections in their login, but never costs or margin.

## The quote and confirmation PDF

Open **On the quote** to fill in the payment terms, the client's PO number, whether they collect or we deliver (and where to), and the terms printed on the PDF. **Notes** are just for us and never go on the PDF.

Once a hire is saved:

- **Preview PDF** shows it on screen. **Download quote PDF** saves it. Each one saves the hire first.
- While it's a quote, the PDF is a **Hire Quote** with its **Valid until** date. Once confirmed it's a **Hire Confirmation**.
- It's in PSG's letterhead (the PSG logo, navy and PSG blue), laid out like the workshop's sales quotes, with the rentals company's address and phone. The kit is grouped by category with a total for each, then transport and other charges. The dates out and back and the days charged are under the totals.
- **Mark quote as sent** records when it went to the client, and keeps the quote as a version (below).

## Quote versions

Each time you mark a quote as sent, the quote is kept as it stood: **v1**, **v2** and so on. They're listed under **Quote versions** on the hire, each with what it came to, when it was sent and who by.

- **Changed since v1** shows when you've changed what the client would see (kit, prices, charges, sections, dates, terms) since the last version. Internal notes and what things cost us don't count. The button then reads **Mark changed quote as sent (v2)**.
- **Keep this as v2 without sending** keeps a version you're not sending yet, for example an option you want to come back to.
- **PDF** on a version shows that version's PDF exactly as it was, numbered with its version (for example H-2026-014 v2).
- **Go back to this** puts that version's kit, charges, sections, dates and prices back on the form. Nothing changes until you **Save**. Crew booked and sub-hires stay as they are now. A product that's since gone from Kit is left off, and you're told.
- Marking it sent again when nothing has changed doesn't make another version.
- When a client accepts a quote from their login, the hire shows which version they'd been sent: **Accepted by … (v2): confirm it**.

Versions are for quotes. The client's login shows the latest version you sent, so you can work on changes without them seeing until you send again. Once a hire is confirmed its versions stay listed, but no new ones are kept.

## Duplicating a hire

**Duplicate** on any saved hire makes a new quote from it. Give it a name and the date the kit goes out. The return date, any section's own dates and the crew days all move by the same amount.

The copy has the same client, kit, prices, charges, sections, crew needed, terms, delivery and notes, as last saved. It gets a fresh **Quote valid until**: 14 days from today (3 days for a crew job). It shows **Duplicated from H-…** so you can find the original.

Crew lines on the quote come across as crew lines (they become crew jobs again when the copy is confirmed). Travel and stay comes across too, on the new dates, every item set back to **To book** with no booking reference. These stay on the original: scans, crew offers and bookings (other crew jobs come across with nobody on them), sub-hires, Finance flags, the client's PO number, when it was sent or accepted, and its quote versions.

## Flagging to Finance

The rentals team doesn't do the invoicing or the paying. Instead you **flag** each one to Finance. Everyone with the Finance module is told (as their notification settings say), and it shows in **Finance › Money in › Rentals & Crew**.

- **Ready to invoice**: on a confirmed, out or returned hire, click **Flag ready to invoice**. Finance gets the client, the hire's total and VAT, when it's due (from the payment terms: "30 days" or any number of days after today, "In advance" by the day the kit goes out, otherwise 30 days), the customer's PO and who to send it to. Finance then press **Make the draft sales invoice**: it puts a draft in **Sales** for them to check, number and send from the Hub (or they invoice it in Sage and press **Mark invoiced**).
- **Crew job fees**: for a crew job, the fees can go to Finance before the job (for clients who pay first) or on their own with **Flag fees only (expenses later)**, and the crew's expenses after with **Flag expenses and extras to invoice**. See [A crew job from start to finish](/help/crew-job-start-to-finish).
- **Crew ready to pay**: on a hire's crew job, each booked person has **Ready to pay**. Each person is flagged on their own, for their pay (by the day or the job, or the hourly rate × the hours).
- **Sub-hire ready to pay**: each sub-hire with a supplier and a cost has **Ready to pay**.
- **Repair ready to pay**: a repair sent to a supplier, once it has a cost (see Repairs).
- **Travel and stay ready to pay**: each hotel, ticket, mileage claim, per diem or expense on a confirmed hire has **Ready to pay**. A hotel or ticket is paid to its supplier; mileage and per diems to the person they're for.

Once flagged, you'll see **With Finance**, the amount and the day it was flagged. If the hire (or the pay, or the cost) changes, it says what it comes to **now**: click **Update Finance** to send the new amount. **Withdraw** takes it back while Finance hasn't done it yet. Releasing a booked person, removing a sub-hire or cancelling the hire withdraws its open flags too.

When Finance has done it you'll see **✓ Done by Finance**, with their reference. After that it can't be changed or withdrawn from the hire (ask Finance), and a hire with anything Finance has done can't be deleted.

Hires invoiced before December 2026 keep their link to the invoice that was raised in Finance.

## Crew on a hire

Saved hires have a **Crew** panel: add a crew job (for example 2 technicians going out with the kit), ask people from the crew directory if they're free, and book who you want. It works the same as on a production; see [Crew](/help/crew).

Pick a role from the crew rate card (see below) under **Crew rate** when you add the job: it fills in the role, the pay and the client charge. You can still change them for this hire. For an hourly rate, the client charge is the hourly charge × the hours, and it follows the hours if you change them.

On a hire, a crew job also has **Charge the client £ (each)**. For a job added here (not from a crew line on the quote), when people are booked, a crew line is added to the hire's other charges (the charge × how many are booked), and it's kept up to date as people are booked or released. These crew lines show on the hire, its PDF and its invoice, and aren't edited by hand.

## Crew on the quote

To price crew on a quote, use **+ Add crew** under the charges (or in a section of an event quote). Give the **role**, how many **people** and how many **days** (whole or half days), with **£ a day** (what the client is charged for each person each day) and **pay a day** (what each person is paid). Typing or picking a role from the crew rate card fills in both; an hourly rate becomes a day at its usual hours. The line reads, for example, **Crew: 2 × Lighting technician, 3 days**, and counts 2 × 3 = 6 days in the quote's total, cost and margin. It shows like that on the PDF, under Crew, priced by the day.

**When the hire is confirmed**, each crew line becomes a crew job in the **Crew** panel, ready to ask people and book them:

- It has the line's people as its places, and its pay and charge a day.
- One day: the job is on the hire's first day (or its section's, when the section has its own dates). Change the date on the job if it's another day.
- More than one day: the job is a run of days in a row from that first day, and each person is booked for the whole run.
- A message tells you how many crew jobs were made. A crew line added to a hire that's already confirmed becomes a job when you save.

The quoted line stays on the hire at what was quoted, whoever is booked: it shows **quoted crew, now a crew job below**. Change the job's places or rates and the line follows. If you remove the job, its line stays on the hire as a plain charge, so the price agreed with the client isn't lost; remove that charge too if it's no longer wanted.

A quote that's only crew, with no kit, can still be confirmed.

## Travel and stay

Under the crew on a saved hire, **Travel and stay** keeps what it costs to get the crew there and put them up: hotels, travel, mileage, per diems and other expenses.

- **+ Add a hotel**: pick it from the **Hotels** list (or type its name), who it's for, the **check-in** and **check-out** dates and how many **rooms**. The nights are worked out for you: 2 nights × 2 rooms counts as 4. Give what it **costs us** a room a night.
- **+ Add travel, mileage or an expense**: pick **Travel** (tickets), **Mileage** (miles, at 55p a mile unless you change it), **Per diem** (days) or **Expense** (items), say how many and what each costs us.
- **For**: anyone booked on the hire's crew jobs, or type a name (for example **Driver** or **Whole crew**). Put it in a section of an event quote if you want it in that section's margin.
- **To book** or **Booked**, with the booking reference and notes. The heading counts what's still to book.

Everything here counts in the hire's cost and margin (and the section's), and in the **Margin** report as **Travel & stay**.

**Charge the client**: give a **£ each** and it's added to the hire's charges, marked **from Travel and stay below**, and on the quote and PDF. Change the stay or the price and the charge follows; clear the price and the charge goes. Its cost is only counted once.

**Rooms to book**: anyone booked on the hire for a run of days in a row needs a room for the nights in between (a single day needs none). Those not yet covered by a hotel on the hire are listed; **Book a room** fills in a hotel for them with the dates.

On a confirmed hire, each one can be flagged **Ready to pay** to Finance (see Flagging to Finance). Removing one withdraws its open flag; once Finance has paid it, it stays.

## Warehouse: prepping and scanning out

**Warehouse** lists the hires **to prep** (confirmed, going out in the next two weeks) and the hires **out now**. Click one to open it.

Scan with any of these:

- **A handheld scanner**: it types the barcode into the box and presses Enter. The box stays ready for the next scan.
- **The phone's camera**: click **Scan with the camera** and hold the barcode inside the box. The first time, your phone asks to let the Hub use the camera.
- **Typing** the barcode and pressing **Out**.

In **Prep: scan out**:

- The **pick list** shows each product, how many are needed from our kit, how many are scanned, and which **shelves** to find the rest on.
- Each scan is checked. A unit that isn't on the hire, is in repair or lost, has failed an inspection, is still out on another hire, or is one more than needed is refused, with a red message saying why.
- A unit whose inspection is overdue still goes out, with a warning under the green message, so you can swap it for another if there's time. One that has never had the inspection goes out with no warning; it shows on **Inspections** as never done.
- **Scanning a case scans everything packed in it.** Cases ride along without being on the hire.
- The first scan marks the hire **Out**.
- **Take off** removes a unit scanned by mistake.

## Checking kit back in

Open a hire from **Out now** and choose **Check in**, then scan each unit as it comes off the truck. Scanning a case checks in what's packed in it. If a unit was out on a different hire, it's checked in on that one and the message says so. To check something in without finding its hire first, use **Check something in** at the top of Warehouse.

- **Damaged…**: say what's wrong. The unit goes **into repair** and a repair is opened on the **Repairs** page, linked to the hire, so it can't go out until it's fixed. Add a charge if the client is paying for it; it's added to the hire's other charges. Damage found later can be reported from **Back in** with **Found damage…**.
- **Photos of the damage**: on the Damaged form, add up to 6 photos (on a phone you can take them there and then). They go on the check-in, on the hire and on the repair it opened. To add more afterwards, use **+ Add photos** under the unit in **Back in**, or on its repair.
- **Missing…**: the unit is marked **lost**, with a charge if you like (it starts at the replacement cost). If it turns up, click **Turned up OK** to put it back in service.
- **Mark the rest missing** marks everything still out as missing in one go.

When every unit is back (or marked missing), the hire is marked **Returned** automatically. A hire can't be marked returned or cancelled while units are still out.

Damage photos also show on the hire itself, under **Damage photos**, with each unit's barcode. They're for the rentals team only: client logins don't see them. Deleting a photo can't be undone.

## Stock: places and counts

Open **Stock** from the space's menu. It has three tabs.

### Places

Add each **site** (the warehouse, an overflow store, a venue store), then its places, one a line: for example `Bay A · Shelf 1`. Every place gets a label code like `LOC-0012`. **Print labels** gives a sheet of QR labels for a site, 8 to an A4 page; stick them on the bays and shelves.

Rename a site or place by typing over its name; every unit in it follows. **Stop using** hides a place from the pickers (move its kit out first). A place can only be deleted if it's empty and has never been in a count.

If people typed shelves on units before places existed, they're listed under **Shelves typed on units**. Tick them, pick a site, and each becomes a place with its units in it.

### Move kit

Scan a place's label (or pick the place), then scan everything going there. A case brings everything packed in it. You can also set a unit's place on **Kit**.

### Counts

**Start a count** of one place, a whole site, a category, or everything. Then scan what you find, with a handheld scanner or the phone's camera:

- Scan a place's label to say where you are.
- Kit the Hub had somewhere else **moves to where you found it**, and the count notes where it was.
- Scanning a case counts everything packed in it.
- Kit out on a hire, or away at a supplier for repair, isn't expected on the shelf, so it's never "missing".
- A unit marked lost that turns up goes back in stock.
- **Take back** undoes a mis-scan, and puts the unit back where it was.

**Finish counting** when you're done. Anything not found goes on the review list. A **lead** (someone an admin has ticked under **Count leads** at the bottom of the Counts tab; until anyone is, Hub admins) ticks which are lost and closes the count; the rest are left as they are. Nothing is marked lost until a lead closes it. Closed counts stay on the list with what was decided.

## Repairs

The **Repairs** page lists every unit in repair. A repair is opened when a unit:

- comes back **damaged** (on Warehouse),
- **fails an inspection**, or
- is reported with **+ Report a fault** (scan or type its barcode and say what's wrong).

While a repair is open the unit can't go out on a hire. On each repair you can:

- See its **damage photos** (click one to open it full size), and add more with **+ Add photos** while it's open. Up to 12 photos on a repair.
- Note the **work done** and the **cost** (ex VAT), then **Save**.
- **Send to a supplier**: who it's going to and when. Click **Back from…** when it returns.
- **Ready to pay**: once a supplier's repair has a cost, flag the bill to Finance (see Flagging to Finance).
- **Charge the client**: for kit that came back damaged, add a damage charge to the hire it came back from. It shows what's been charged so far.
- **Fixed**: the unit goes back into service. If it failed an inspection, type who **retested** it to record a pass today; otherwise it stays blocked until a pass is recorded.
- **Write off**: beyond repair. Say why under Work done; the unit is **retired** and can't be hired again.

**Show finished repairs** lists the last 50 fixed or written off. **Open again** puts one back in repair.

## Inspections

Inspections are set on the **product**, and every unit of it needs them. On **Kit**, open a product and click **+ Add inspections**: pick the check (PAT test, LOLER examination, visual inspection, service, calibration, or another you name) and how often, in months. Each unit keeps its own results.

On Kit, under each unit's status, you'll see where it stands: ✓ and when it's next due, **due** within 30 days, **overdue**, **no result on record**, or **failed**.

To record results, go to **Repairs → Inspections**:

1. Pick the check, who did it (a name or contractor), the date, and **Pass** or **Fail**.
2. Scan or type a barcode and press Enter. The form stays as it is, so on a PAT day you can scan one unit after another.
3. For a fail, say what failed in **Notes**. The unit goes into repair.

The page shows how many are failed, overdue, never done and due soon, and lists the units that need doing.

## Reports

**Reports** (in the space's menu) shows how the space is doing over a period. Pick **Last 12 months**, **This year**, **Last year** or **This month**, or set your own dates (up to 3 years).

A hire counts in the month its kit **goes out**. Confirmed, out and returned hires are revenue; quotes show separately as **pipeline**; cancelled hires don't count. All figures are ex VAT.

- **Revenue**: by month (with the pipeline beside it), by client, and by category (kit by its category after discounts, then crew and other charges).
- **Margin**: each hire's revenue less what it cost us: the cost of its charges (crew pay included), its sub-hires, its travel and stay, and repairs to kit damaged on it. What the client was charged for damage is in the revenue. Click a hire to open it.
- **Kit use**: for each product, the unit-days it was booked (on confirmed, out and returned hires, less anything sub-hired) out of the unit-days you owned it, its revenue, repair costs, and its revenue against its replacement cost. Products that were never out are marked.
- **Crew**: everyone booked on a hire in the period, with the jobs they did, their pay and what the client was charged for them.

The tiles at the top give the totals. Each table has **Download CSV** (for Excel) and **Download PDF** (in PSG's letterhead).

## The Crew page

**Crew home** (under **CREWING** in the menu) has five tabs:

- **To do**: what needs doing on crew bookings, and who's working this week.
- **Diary**: every crew job on this space's hires for the next three months, with who's booked and how many places are still to fill. Click a hire to ask people and book them.
- **Who's free**: pick a day to see everyone in the crew directory who isn't already booked that day, on a hire or a production. It doesn't know about work they have elsewhere, so check with them.
- **Directory**: the crew list with phone, email and who's booked on the chosen day. Add or change people in the crew directory (it's shared with the rest of the Hub).
- **Rates**: the crew rates (see below).

## Crew rates

There's one crew rate card for the whole Hub, in **Crew › Rates and IR35** (**Pay rates and IR35** in this space's menu). Each position has what we pay (crew by the hour, freelancers by the day) and a **client charge** for quotes: by the day, by the hour (with the usual hours) or for the job, with a note clients see and **Show the charge on the rate card clients see**. Clients only ever see the charge, never the pay.

The **Rates** tab on Crew home shows the card, with **Change rates →** to edit it. When you add a crew line or crew job to a hire, picking the role fills in the charge and pay. You can still change them for that hire. Changing a rate never changes crew jobs already set up from it.

## The rate card

**Rate card** lists every product that has a day or week rate and at least one unit in service, by category, ex VAT. Cases, unpriced kit and retired kit are left off, and it never shows stock levels or what kit costs us. Below the kit come the crew roles marked for the rate card, with what each person costs the client (never what they're paid). **Download PDF** makes a rate card in PSG's letterhead to send to anyone. Client logins see the same rate card.

## Client logins

A client company's logins get a **Hires** tab. (An admin sets a login up in **Admin → Users**: role **Client**, and their **Client company**.)

To link a hire to a client company, type and pick it under **Client company** on the hire. Its name, billing email and billing address fill in.

- **What they see**: confirmed, out and past hires, plus **quotes once you've marked them as sent**. Quotes you're still working on stay hidden. They see the kit, dates, charges and totals. They never see internal notes, sub-hires or what kit costs us. A quote shows **as you last sent it** (with its version number): changes you make afterwards stay hidden until you send it again. Once a hire is confirmed they see the hire as it stands.
- **PDFs**: they can download the quote or confirmation PDF.
- **Accept quote**: on a quote they've been sent that's still in date. You're told (with a notification), and the hire shows **Accepted by …: confirm it**. Accepting doesn't book anything: you confirm the hire as usual, and the kit check runs then.
- **Ask for a quote**: they give a name, dates, collection or delivery, and pick kit and quantities from the rate card, with a note for anything else. It arrives as a new quote marked **Requested by the client: price it**, with their note in the hire's internal notes. Price it, then send it (and mark it sent) so it shows on their login.

Notifications go to people whose home company is this space, or to admins if nobody is.

## Availability

**Availability** shows each product against the next two weeks (or four): the number in each box is **how many are free that day**.

- Pale shading: some are on hire.
- Amber: none left.
- Red: short, because more is booked than you have.
- A dot (•): some are also pencilled on a quote.

Use **Earlier**, **Today** and **Later** to move through the dates, or pick a start date. Tick **Only kit that's booked** to hide everything that's sitting on the shelf. Click a product to open it on Kit; the list underneath links to each hire in the dates.
