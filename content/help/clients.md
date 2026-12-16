---
title: Clients
summary: The Clients list and each client's page: contacts, billing details, credit limits, notes, files and tidying up duplicates
section: Business development
order: 2
paths: /clients
---
## Who can use clients

Clients have their own item, **Clients**, in the menu. Admins and staff with the **BD** module can add and edit them. Staff with the **Productions** module can look them up. Only admins can delete a client.

## Adding a client

1. Go to **Clients** in the menu and choose **+ Client**.
2. Enter the **Name**. Pick a **Type** (promoter, venue, council, broadcaster, corporate or other) and add a **Website** and **Notes** if useful.
3. Fill in **Billing Details** if you have them: **Billing Name** (the legal entity), **Billing Address** and **Billing Email**. The billing email can hold several addresses, separated by commas (up to 5): sending an invoice, a statement or a reminder fills them all in.
4. Choose **Add Client**.

You can also add a client while making a quote: type their name in the client box and choose **+ Add "…" as a new client**. See [Quotes](/help/quotes).

**Find on Companies House**, at the top of Billing Details, fills them in for a UK company. Type the company's name or number and pick it from the list: its registered name goes in **Billing Name**, its registered office in **Billing Address** (and the client's own address if that's empty), and its **Company number** is saved. Companies that are dissolved or in liquidation show their status in red. A sole trader or partnership won't be on Companies House, so type their details yourself. It works the same when you edit a client.

The billing details go on the client box of quote PDFs. If they are blank, the client's name and address are used instead.

## The clients list

**Clients** in the menu lists every client. Click anywhere on a client's row to open their page; **Edit** changes their details.

Each row shows:
- their type and how many open deals they have (target accounts have a star and come first);
- **Latest** and **Next**: their most recent show or job and the next one booked, each a link;
- **Missing**: anything still needed for invoicing: billing email, address, Sage code or company number;
- for people with the **Finance** module: what they **owe** (with how much is **overdue** in red), their sales **this year** and **last year**, and how many days they take to pay on average, and how many days after the due date, over the last 12 months. Sales are invoiced amounts net of VAT, less credit notes, in the financial year from 1 April.

Search by name, billing name, email, Sage code or company number. The buttons above the list show **All**, **Owes money**, **Overdue** (Finance only), **Missing details**, **Target accounts** or **Archived**. **Sort** puts them in name order, most owed, biggest this year, most recent work or **Slowest payers** (Finance only), to see who to chase or ask to pay before the job.

**Archiving a client:** open **Edit** and tick **Archived** when you no longer work with them. They leave the Clients list and the client pickers on deals, quotes and jobs, but their shows, quotes and invoices stay as they are. Find them under **Archived**, and untick it to bring them back.

## A client's page

Click anywhere on a client's row in **Clients** to open their page. It brings everything together:

- **Edit details** under their name changes anything about them, including archiving.
- **Open deals** with their weighted value, deals **Won**, and **Productions**.
- **Money**, for people with the **Finance** module: what they **owe**, how much is **overdue**, what they've **paid this year** (from 1 April; write-offs don't count) and how many days they usually take to **pay** (the average for invoices paid in full in the last 12 months), in red when they pay more than a week late. **Statement** makes and emails a statement, as in Finance.
- **Notes and activity**: add a **note**, **call**, **email** or **meeting** with what was said. The list also shows what happened on the Hub: quotes sent, accepted or declined, deals added and moved, shows starting, and (for Finance) invoices issued and paid. Tick **Notes only** to see just the notes. You can delete your own notes; admins can delete any.
- **Files**: keep their contracts, terms, PO paperwork and credit forms here. Choose the kind of file, then **+ Upload**. PDF, Word, Excel, pictures, text and saved emails, up to 25 MB each.
- **Quotes** with their status and total before VAT, and **Jobs** with their dates. Click one to open it.
- **Deals**: each deal with its stage, value, owner and next follow-up. Deals that need attention are shown in amber.
- **Contacts**: choose **+ Add** to add a person with their role, email and phone. Hover over a contact to **Remove** them.
- **Productions** for this client, with the PM fee.
- **Sales invoices**, for people with the **Finance** module. These are matched where the invoice's client name is the same as the client's name or billing name, so keep the spelling the same.
- **Details**: their address, company number (a link to Companies House), billing details, payment terms, Sage code and notes.

Adding notes and files needs the **Business Development** module, like changing a client.

## Tasks from notes

When you type a note that sounds like something to do (*send*, *chase*, *follow up*, *need to*, *call back* and so on, or a date like *by Friday*), the Hub ticks **Make it a task** under it and guesses the due date from what you wrote: *today*, *tomorrow*, a weekday, *next week*, *end of the month*, *in 3 days*, *12 Jan* or *12/1*. Change the title, who it's for (you, unless you pick someone) or the date, or untick it.

For a note already on the page, choose **Make a task** under it.

The task goes on **My tasks** for the person it's for, showing the client, and they get a notification if it isn't you. The client's page lists their open **Tasks**: tick one to mark it done. The note shows *task to do* or *task done*.

## Contacts and billing contacts

On a client's page, **+ Add** a contact or hover over one and choose **Edit**. A contact's email can hold several addresses: separate them with commas.

Tick **Billing contact** for everyone who deals with invoices: a client can have as many as they need. When Finance send an invoice or a statement, it goes to the client's billing email **and** every billing contact's addresses (no one twice).

## Credit limit

People with the **Finance** module can set a **Credit limit** in **Edit details**. When the client owes more than that (including VAT), a red warning shows:
- on the client's page;
- on the Clients list, with an **Over credit limit** button to list them;
- on their quotes, under the client.

Everyone sees the warning; only Finance see the limit and what they owe. Leave it blank for no limit.

## Downloading the list

**Download CSV** on the Clients page saves the client list as a spreadsheet: details, billing contact, Sage code, latest and next work and what's missing. People with Finance also get the credit limit, what's owed and overdue, and this year's and last year's sales. Archived clients are included when you're looking at **Archived**.

## Tidying the client list

Choose **Tidy up** on the Clients page.

**Duplicates** (admins only) lists clients that look like the same company: the same company number or Sage code, the same name apart from *Ltd*, *Limited* or *The*, or nearly the same spelling.
- Choose which one to **keep**. The Hub shows what will move across (deals, productions, quotes, jobs, invoices, hires, storage, contacts, client logins, notes and files) and which blank details will be filled in from the other one.
- If both have a different detail, such as two Sage codes, the kept one's stays. Merge the two accounts in Sage too.
- **Merge** moves everything, adds a note to the kept client saying what was merged, and deletes the other one. It can't be undone.
- **Different companies** takes the pair off the list for good.

**Companies House check** goes through clients without a company number or an address, one at a time.
- The Hub searches Companies House for the client's name; search again with another name if the right one isn't there.
- **Use this** fills in the company number, and the registered office if they have no address. Tick **Replace their address** to swap an address they already have.
- **Not on Companies House** (councils, sole traders, companies abroad) takes them off the list. **Skip for now** leaves them for later.

## Target accounts

A target account is a client we want to win work from.

1. Open the client's page.
2. Choose **Make target** (or **Edit** if it is already one).
3. Tick **Target account**, choose an owner and note where the lead came from.
4. Choose **Save**.

In the list, a target account with no open deal is flagged in amber, so nobody forgets to follow it up.

To start work with a client, add a deal for them. See [Business Development](/help/bd-pipeline).
