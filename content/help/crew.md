---
title: Crew
summary: Costing crew with staffing costers, booking crew onto a production, asking crew if they're free by a private link, and the crew directory
section: Productions
order: 6
paths: /productions/*?section=crew, /productions/*/costers/*, /crew
---
## The crew directory

Open **Crew** from the main menu to see everyone in the crew database. The count at the top shows how many people there are.

Search by name, discipline or company, or pick a discipline from the list to narrow it down. Each row shows the person's discipline, contact details, company, insurance and the productions they are booked on. People marked **Freelance** have a small badge.

### Adding someone

1. Click **+ Add Crew Member**.
2. Under **Personal Details**, enter their **Name** and pick a **Discipline**. Add their **Phone**, **Email** and **Company**, and tick **Freelance** if they work for themselves.
3. Under **Insurance**, add the **Provider**, **Policy Number**, **Expiry Date** and **Cover Type** (for example PLI or Employers Liability).
4. Add any **Notes** and click **Add Member**.

Hover over a row and click **Edit** to change someone, or **Delete** to remove them from the database.

### Inviting people to the crew app

The **Crew app** column shows where each person is: **Has the app**, **Invited** (with the date), **Not invited**, or **No email**. To invite several at once, tick them (or press **Tick everyone shown not yet invited**, which works with the filters), then press **Invite to the crew app**. Each gets an email with a link to set their password, which lasts 7 days. Anyone who can't be invited is listed with the reason, and if an email can't go from here you get the link to send yourself. You can still invite one person from the **Crew app** box on their profile.

### Standard pay rates

**Standard pay rates**, at the top of the directory, lists what PSG pays someone booked via PSG for each position, per day. Only PSG staff see it. Admins, and staff who can edit production settings, change it: click **+ Position**, fill in the position, day rate and any notes, then click **Save**.

These rates are separate from what a staffing coster charges the producer. Producers, clients and freelancers never see them. When you book someone via PSG, their day rate is filled in from the position that matches their role (or their discipline). You can change it for that booking.

### Insurance warnings

Insurance shows as **Valid**, **Expiring** (within 60 days) or **Expired**. Banners at the top of the directory count expired policies and those expiring within 60 days, so you can chase them before people go on site.

## Staffing costers

A staffing coster works out what the crew will cost, day by day, before anyone is booked. It is laid out like PSG's costing spreadsheet. Find **Staffing costers** at the top of a production's **Crew** tab.

### Making one

Click **+ New coster** and give it a name, such as Get-in or Week 1. A production can have as many costers as you need. You can start one of three ways:

- **From the standard setup:** PSG's usual departments, positions and day rates (see below to change it).
- **Blank.**
- **As a copy of another coster.**

Pick the first day and how many days to show. The first column is always **Paperwork / Advance**, which has no date.

### Adding a day before or after another

To slot in an extra day, such as a prep day before the get-in, hover over that day's column heading and click the **+** on its left (a day before) or its right (a day after). In the **Dates** panel, each day also has **+ Before** and **+ After**. The new day takes the date next to it. Any days it would clash with move along by one, but only as far as the next gap, so a day off later in the run stays put. Days worked on the other days don't change. Give the new day a label, fill in who works it, then **Save**.

### Changing the standard setup

The standard setup starts as PSG's original: Carpenters, Lighting, Sound and Video, with the usual positions and day rates.

To change it, lay a coster out the way you want new ones to start, save it, then click **Save as the standard setup** at the bottom. New costers made from the standard setup then start with that coster's departments and account codes, positions and rates. If its day labels are different from the standard's, you're asked whether to use them (and its notes) too. Choose **Keep the standard's days** when they only fit that show. People, dates and days worked aren't copied, and costers already made don't change.

Only admins, and staff ticked **Can edit production settings** in Admin → Users, see the button. When you make a new coster, the form says who saved the standard setup and when. **Go back to PSG's original** puts it back.

### Filling it in

- **Dates:** open **Dates** above the grid (or click a day's heading) to change each day's label (Travel / In, In, Reh / Perf, Prep…) and date. You can drag a day by its ⠿ handle (or use ↑ ↓) to move it, remove it, add a day or a week, put the days in date order, or move every date to a new start (the gaps between them stay the same).
- **Long costers:** as you scroll down, the dates stay pinned under the top bar, and the names and positions stay on the left as you scroll across. The sideways scrollbar stays at the bottom of the screen.
- **Departments:** each department has its own account code. Add one with **+ Department**. Every department ends with a **Contingency** row: fill in its rate and days like any other row, and it counts towards the total.
- **Positions:** add a position with **+ Position**. It goes in above the department's Contingency row. Drag a position by its ⠿ handle to move it up or down within its department. For each one, pick a person from the crew list, type a name, or leave it as not yet chosen.
- **Days worked:** type 1 for a full day or 0.5 for a half. You can go higher (up to 99, for example 3 for three people on one position), and leave cells blank where nobody's needed. Positions, names and rates can be left blank and filled in later. **Fill** puts 1 on every dated day.
- **Totals:** each row's total is days × rate. You'll also see a total for each department, the cost and headcount for each day, and the grand total.
- **PLI:** for people picked from the crew list, **PLI** shows whether their public liability insurance covers the last day.

The notes cover travel and hotels. By default they say travel is charged at **£0.55 a mile** or a standard class rail fare.

**Download PDF** gives a landscape copy laid out like the spreadsheet. When there are more days than fit across one page, the rest carry on over the next pages, each with the names, rates and totals repeated.

### Signing it off

There are three ways to get a coster signed off:

- **Send to the producer:** they get an email with a private link. They can see the costs and sign them off, or ask for changes, without logging in. The link shows people's names only, never their contact details. If their email has a Hub login, they get a notification as well. You can copy the link yourself if email isn't working.
- **Ask someone at PSG:** they get a notification and sign it off in the Hub. Only that person or an admin can decide it.
- **Agreed outside the Hub:** record who agreed it, when, and how (on the phone, by email). Your name is kept with it.

While it is waiting, the coster can't be edited. Click **Take it back** to edit it again. If the producer asks for changes, you'll be told what they said. Change the coster and send it again: each send gets a new link, and the old one stops working.

If you change a coster after it's been signed off, it goes back to a draft. It then needs signing off again.

### On the Budget

When a coster is signed off, each department's total goes onto the production's **Budget** as its own line. The line uses the department's account code as its nominal code and is described as "Staffing: <coster name>". If you sign off the same coster again, those same lines are updated rather than new ones added. If a department has been taken off the coster, its line goes to £0 rather than vanishing. Deleting a coster leaves its budget lines in place, because spend may already be recorded against them.

### Booking the crew from it

Once a coster is signed off, a **Book the crew** panel appears on it. It lists every row that works at least one day. Contingency rows are never booked.

1. For each row, choose how the person is booked:
   - **Via PSG**: makes one crew job for the row's whole run of days. The person named on the row is asked if they're free. If no one is named, click **Pick people** and choose a shortlist from the crew directory to ask. Check the **Pay £ a day**: it fills in from the standard pay rates, and you can change it. This is what PSG pays them, not what the producer is charged.
   - **Via a company**: type the company's name. They go straight on the production's crew list, tagged with the company, with no offer and no PSG pay.
   - **Direct with the producer**: they go straight on the crew list, tagged as direct.
   - **Leave for now**: nothing happens to that row yet.
2. If a name was typed on the coster rather than picked from the crew directory, add their email or phone. They're added to the crew directory first.
3. Add a call time, where, and notes for the crew if you want them on the offers.
4. Click **Move across**.

Each row moves across once, and then shows how it's going: who's been asked and who's booked. If you remove its crew job, the row can be moved across again.

The person's link shows each day of the run (with half days marked), and their pay as days × day rate = total. A half day is paid at half the day rate. They never see what the producer is charged.

When you book them:

- they go on the production's crew list for their run, at their day rate
- their confirmation email lists each day, with a link to add the days to their own calendar. The same **Add the days to my calendar** button is on their link
- they're on the [calendar](/help/calendar-and-schedule) on exactly their days, not the days off in between
- the hotel rooms they need show under **Rooms to book** on [Accommodation](/help/accommodation-and-hotels)

### If the coster changes after booking

Saving a change to a signed-off coster makes it a draft again, and it needs signing off again. Until then, a note on the coster says how many rows have already been moved across. Nothing is sent to the crew yet.

Once it's signed off again, **Changes to send** lists each row that changed:

- **Days changed**: everyone asked or booked is emailed the new days and pay. Anyone booked stays booked, on the new days, and their call sheets, calendar and rooms to book follow.
- **Someone else on the coster now**: the crew job is removed, and the people on it are told they're no longer needed. Then move the row across again for the new person.
- **Taken off the coster**: the same, or their place on the crew list goes if they were booked via a company or direct.

Untick anything you don't want to send yet, then click **Send**.

### Pay and margin

**Pay and margin**, on every coster, shows each row's charge (what the producer pays), PSG's pay, and the margin, with totals. Only PSG staff see it. It's never on the producer's copy, the PDF or anything the crew see.

- Pay is the day rate on the crew job once a row is moved across via PSG. Before that, it's the standard pay rate for the position, marked with *, as a guide.
- People booked via a company or direct aren't paid by PSG, so they're left out of the margin.
- Contingency isn't counted, as it's never booked.

## Crew on a production

Open the production and choose **Crew**. By default, clients and freelancers do not see this section.

**[Download the step-by-step guide to adding freelancers to a show, with screenshots](/guides/psg-adding-freelancers-to-a-show.pdf)** (7 pages, A4). It ends with what the freelancer sees in the PSG Hub app, which you can send them.

### Booking someone onto the show

1. Click **+ Add Crew Member**.
2. Pick the **Crew Member** from the database. Add them to the directory first if they are new.
3. Add their **Role on this Production**. Leave it blank to use their discipline.
4. Choose **How they're booked**:
   - **Via PSG**: PSG books and pays them. The day rate fills in from the standard pay rates in the crew directory.
   - **Via a company**: they come through an agency or crewing company. Type the **Company** name.
   - **Direct with the producer**: a freelancer the producer engages themselves.
5. Set the **Start Date** and **End Date** they are booked for. Leave the dates blank if they are on the whole run.
6. Check the **Day Rate (£)**, add any **Notes**, then click **Add to Production**.

The table shows each person's role, dates, how they're booked, day rate, contact details and insurance status. Hover over a row and click **Edit** to change their booking, or **Remove** to take them off the show. Removing someone does not delete them from the directory.

### Letting them see the show in the crew app

Booking someone puts them on the show's H&S read list, but they only see the show in the crew app once you give them access. At the top of the **Crew** tab, in **Crew app: who can see this show**, pick them in **Add someone by hand…** and click **Give access**. Only people who have set up the crew app are listed, so [invite them](#inviting-people-to-the-crew-app) first if needed. People booked through a crew booking or a crew offer appear under **Waiting for you** instead: click **Give access** or **Not this time**. Access ends a week after the get-out; **Take away** ends it sooner.

### Where bookings are used

The dates you set here decide who shows in **Crew on this week** on the [Overview](/help/production-overview). Crew can also be assigned to [hotel bookings](/help/accommodation-and-hotels).

## Asking crew if they're free (crew offers)

A **crew job** is a role on a day for some number of people, for example 2 lighting technicians on Saturday, 08:00 to 18:00. Add one with **+ Add a crew job**: the job, the day, the call and finish times, how many people, where, their **pay** (by the day, the hour or the job) and notes for the crew (what to wear, parking, who to ask for).

Then click **Ask people** and tick who to ask from the crew directory (search by name or discipline).

- Each person gets **their own private link**. It shows the job, the times, where and their pay, with **I'm available** and **Can't do it** buttons. **No login is needed.**
- The link is emailed to anyone with an email address in the directory. Use **Copy link** to send it by text or WhatsApp.
- Crew who also have a Hub login with the same email see the offer in their notifications and under **My crew offers** in the account menu.
- Saying they're available **doesn't book them**. Their answers show on the job (Asked, Available, Can't do it), with any note they added.

To book someone, click **Book**. They're told they're booked. If they answered by phone, use **Said yes** or **Said no** to note it. **Release** un-books someone and tells them they're no longer needed. **Ask again** resends the link, and **Withdraw** cancels an offer nobody's booked on.

Once every place is booked, everyone else's link says the job's been filled.

On a production, booking someone adds them to the production's crew list below (with the role, the day and their day rate), and releasing them takes them off again.

## Exporting

On both pages, click **Export** and choose **Export PDF** or **Export Excel** for a crew list. In the directory, the export follows your search and filter.
