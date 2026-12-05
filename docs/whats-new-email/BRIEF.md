# Weekly "What's new in PSG Hub" email

Mock-ups in this folder: psg-staff.html/.png and tws-only.html/.png (match these).

## 1. Release notes
- New table release_note: title, one-line summary, area (Productions, TWS, Rentals & Crew, Tenders, Notifications, etc.),
  link to the page, permission/area needed to see it, optional screenshot, highlight yes/no, shipped_at, published yes/no.
- From now on, whenever you ship a user-facing change, add a release_note in the same commit.
  Plain English for staff, not developers. Skip fixes nobody would notice.
- Admin > What's new: list, edit, hide, add by hand, and pick the week's highlight
  (if none picked, use the note that reaches the most people).

## 2. The email
- Sent Mondays 08:00 UK time by the existing daily notification job.
- Covers notes published Monday to Sunday of the previous week.
- Each person only sees notes for parts of the Hub they can open (same rule as notifications).
- Layout (psg-staff mock-up): header with PSG logo and date, "Morning [first name]", counts by area,
  highlight of the week (screenshot, summary, button), then sections by area, each item with title,
  one-line summary and "Open it" link. Footer: Help and ideas link, "See everything new", My notifications link,
  company name and address. Dark PSG theme.
- People with PSG and TWS access get a "The Workshop Stoke" section in the PSG email.
- TWS-only users get the TWS-branded version (tws-only mock-up): TWS logo, steel header with timber line,
  whitewash and timber colours, TWS items only, link to the TWS roadmap. Never PSG navy.
- No notes for that person = no email.
- Opt-out per person in My notifications. Build the email as table-based HTML with inline styles
  so it renders in Outlook; dark backgrounds need bgcolor attributes as well as CSS.

## 3. In the Hub
- A "What's new" page showing the same notes, newest first, filtered the same way (TWS space shows TWS notes in TWS look).
- A dot on the Help button when there's something new since the person last looked.

Done when: next Monday, staff get one email listing last week's additions, filtered to what they can access;
TWS-only users get the TWS version; the same list shows in the Hub.
