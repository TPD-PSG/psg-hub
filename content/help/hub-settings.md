---
title: Hub settings
summary: Companies and their spaces, approval limits, notifications, Teams, Zoom and WhatsApp, phone apps, the news banner and system status
section: Admin
order: 3
paths: /admin/settings
---
## Opening Hub Settings

Only admins can open Hub Settings. Go to **Admin**, then **Hub settings**.

## System Status

This shows when each background job last ran and whether it worked, such as the email import, backups and the daily notifications. Click **Refresh** to check again.

It also lists **Report emails not imported**: show report emails that the Hub couldn't import. These also appear in **Needs you** on Home for admins. **AI use, last 30 days** shows how often AI features were used.

## Entities and revenue targets

These are the group's companies. Deals and productions each belong to one, and the Director dashboard compares each company's confirmed and pipeline revenue with its target.

- Type a name and click **Add entity** to add a company.
- Type a target in a year's column. It saves when you click away.
- Use **↑** and **↓** to change the order, and **Rename** to change the name.
- **Archive** hides a company without losing anything. **Show archived** lists them, and **Restore** brings one back.
- **Delete** only works for a company nothing uses yet. Archive it otherwise.

### A company's space

A space gives a company its own home page in the Hub, in its own colours. People with that company as their home company land there when they sign in, and PSG staff can open it too.

Click **Space** on the company's row and fill in:

- **Switch the space on**: nobody can open it until this is ticked.
- **Web address**: the short name in its address, such as tws.
- **Kind of space**: **Workshop** (builds, planner, quotes and materials, like TWS) or **Rentals & Crew** (rental kit, packages, hires and availability; see [Rentals & Crew](/help/rentals-and-hires)).
- **Short name**, shown in the top bar.
- **Colour** and **Logo** (PNG, JPEG or WebP, under 1 MB).
- **Address** and **Phone**, used as the letterhead on its quotes.

Check the top bar preview, then click **Save space**. **Open the space →** takes you to it. A company with a space shows **Space ✓**.

Home companies are set in [Users and permissions](/help/users-and-permissions).

## News Banner

Type a message and click **Save banner**. It shows at the top of Home in the old look for everyone. Click **Clear** to remove it.

## Contact Sheet Sections

These are the default sections on every production's contact sheet, in order. Add one, move it with the arrows, or remove it. Removing a section doesn't touch existing contacts.

## Quick Links

Links to outside tools, shown on Home in the old look. Click **+ Add link**, give it an icon, a **Label** and a **URL**, and click **Add**. Click **Remove** to take one off.

## Notifications

The defaults for how people are told about each kind of notification: **In the Hub**, **Email**, **WhatsApp** and **Teams**. Everyone can change their own in **My notifications → Settings**.

- Tick or untick the boxes, then click **Save** (it says how many changes you have made). **Undo** puts back what's saved.
- **Changing a default only affects people added from now on.** Everyone already in the Hub keeps what they have: anyone who hadn't chosen for themselves keeps the old default.
- **Locked** keeps a notification on in the Hub for everyone, whatever they've chosen. Incidents reported and machines failing their check start locked.
- The **Your builds** rows are for client and designer logins.

The starting defaults are what the Hub did before: everything in the Hub, an email when a build is confirmed (to the people on that build's list) and for serious incidents (to the H&S leads), and nothing by WhatsApp.

## Microsoft Teams

**Messages to people.** People who've connected the PSG Hub app in their Teams get the notifications they tick **Teams** for. The box shows whether it's set up on the server and how many people have connected. **Download the Teams app** gives the file to upload in the Teams admin centre; **Send me a test** messages you in Teams. Setting it up is a one-off job (steps in the Hub's docs/teams.md).

**Channels.** A Teams channel can get chosen notifications, once each, whoever they're for.

1. In Teams, open the channel's **⋯ → Workflows → Post to a channel when a webhook request is received**, and copy the link it gives you. Treat it like a password.
2. Click **+ Add a channel**, give it a name, paste the link, tick the notifications it should get, and click **Add channel**.
3. Click **Test** to check a message arrives.

For each channel, **Choose notifications** changes what it gets, **Pause** stops it for now, and **Remove** takes it away. Only the end of the link is shown once it's saved. Everyone in the channel sees what's posted, so choose with care (an incident's description, for example).

## Approval limits

**Approval limits** sets who can approve supplier invoices and payment runs, and how much. The table lists admins and everyone with Finance.

- **Can pay alone**: they can approve anything, including what they typed in or made themselves.
- **Approval limit (£)**: everyone else approves up to their own limit, and never their own work. Over it, their OK waits for someone whose limit covers it. No limit set means they can't approve. Finance logins that are view only can't approve.
- **Budget owners** (PMs and show teams) with no limit of their own can say "we got this" on their own invoices up to the amount you type.

Click **Save**. The other admins are told, and the change is listed under **Changes**. Until the list is first saved, every admin can pay alone. Changes also show in the audit log; see [Users and permissions](/help/users-and-permissions).

## Teams and Zoom links

When a meeting poll's time is picked for a Teams or Zoom meeting, the Hub can make the meeting and put its link in everyone's invite. Each box shows **On** or **Off**. When it's on, **Check it works** tests the connection without making anything. Until it's set up, organisers paste the link in. See [Meeting polls](/help/meeting-polls).

## WhatsApp

Notifications go by WhatsApp to people who add their mobile number and switch WhatsApp on in **My notifications → Settings**, for the notifications they tick there.

- The box at the top says whether WhatsApp is **Set up** on the server, how many messages have gone this month against the limit, and how many people have switched it on. **Latest failures** shows any messages WhatsApp refused.
- **Monthly limit** stops sending for the rest of the month once reached (500 to start). 0 stops WhatsApp messages altogether. Click **Save limit**.
- Once it's set up, **Send me a test** sends a message to your own WhatsApp (add your number in My notifications → Settings first).

## Phone app review login

Apple and Google sign in to PSG Hub and TWS Hub to check them before they go in the stores. The box shows the two sample logins and whether the fixed code is set. These logins only see sample data: a sample crew job (PSG Hub) and a sample workshop with one build (TWS Hub).

- **Make the sample logins** sets them up. Put each email and the code in the store's review notes.
- **Remake the sample data** just before sending a new version for review, so its dates are current. This signs any reviewer out.
- **Take them away** removes them.

## Phone app switch-over

Once PSG Hub and TWS Hub are in the stores, use **Phone app switch-over** to move people onto them.

- **Store links**: add each app's App Store and Google Play links, then click **Save links**.
- **Who has the app**: how many people have each app. **Hasn't got it** and **Everyone** switch the list. Click **Send** on a row to send that person "Get the app", or send it to everyone who hasn't got it. It goes by email, WhatsApp (for people who chose it) and a Hub notification. Anyone asked in the last day is skipped.
- **Web crew app**: set **Warn from** and **Switch off from**, then click **Save dates**. From the warning date the web crew app shows "Use the app" with the store buttons and keeps working. From the switch-off date it shows only the buttons. Crew booking links aren't affected.

## Seasonal Effects

Choose an **Effect**, such as Christmas snow, or **Auto** to follow the time of year, or **Off**. Set the **Intensity**, and **How long**:

- **A short burst** (the default): about 10 seconds when someone opens the Hub, then it fades away. It doesn't come back on other pages until they next open the Hub (a new browser tab or window).
- **All the time**: it keeps going on every page.

The sign-in page always has the effect the whole time. Click **Preview** to see your choice, then **Save settings**.
