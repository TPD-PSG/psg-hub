# Replace TeamTrack: gap check against the PSG Hub (6 Dec 2026)

Brief: `replace-teamtrack/BRIEF.md` and mock-ups 01–19. Hub: `theatre-pm` as it stands today.
Read-only check: nothing in the repo was changed.

**Key:** **Have** = the Hub already does it. **Change** = something is there but needs extending. **New** = nothing there yet.
File references are for the developer. All paths are under `theatre-pm/`.

## The short version

- The Hub already has much of the booking side. That includes a crew directory, crew jobs with "are you free?" links, booking, clash warnings, a resource planner, staffing costers, crew expenses with 55p mileage, holidays, payment runs with a Wise bank file, and freelancer invoices matched to bookings.
- The big gaps are these:
  - **One person record** with a worker type (staff, freelancer or crew) and locked private details.
  - **Shift-level times** (hours, not half days).
  - **A signed-in crew app**.
  - **Self-billing**.
  - **Safe-working rules** (rest, WTD, lunch).
  - **Ratings**.
  - **Kit to bring**.
  - **A crew chief**.
  - **The TeamTrack import**.
- There are three separate "people" lists today: PSG's crew directory, TWS's staff profiles and Hub logins. Joining them up is the first job, and the biggest decision.

---

## 0. Things the whole brief leans on

| Brief item | Status | In plain words | Where (for dev) |
|---|---|---|---|
| Person has `worker_type` (staff, freelancer, crew), shown as a chip | **Change** | The crew directory only has a "Freelance" tick box. There is no way to say "crew (self-billed)" or "freelancer (invoices us)". Staff live in a different place (Hub logins). | `prisma/schema.prisma:471` `Crew.isFreelance`; chip at `app/crew/CrewView.tsx:205`; staff = `User` (`schema.prisma:10`); TWS people = `StaffProfile` (`schema.prisma:2498`) |
| "Crew" area permission | **New** | There is no Crew area to switch on per person. Today, crew pages follow the Productions permission and the Rentals & Crew space. | `proxy.ts:14` (`/api/crew` gated by `productions` write); `lib/permissions.ts:25-48` |
| Crew pay days: 1st and 3rd Friday, bank holiday means the working day before, cut-off as a setting | **New** (bank holiday list **Have**) | The Hub already knows England and Wales bank holidays up to 2029. Nothing works out crew pay days yet. | `lib/leave.ts:14` `BANK_HOLIDAYS` |
| Mileage 55p, as a setting | **Have** | Already a setting an admin can change on the Crew expenses page. | `lib/crewExpenses.ts:6` (`crewExpenseMileRate`); `lib/crewExpensesCore.ts` |
| Release note per stage | **Have** (process) | The What's new file is there to add to. | `content/whats-new.json` |

## 1. People

| Brief item | Status | In plain words | Where (for dev) |
|---|---|---|---|
| Freelancer/crew profile (04): roles and skills | **Change** | One "discipline" per person from a fixed list. There is no second skill and no groups. | `schema.prisma:467`; list at `app/crew/CrewView.tsx:26-34` |
| Day rates on the profile | **Change** | PSG crew have no rate of their own. Rates sit on the position, or on each booking. TWS profiles do have day, week and month rates, which only workshop managers see. | `CrewPayRate` `schema.prisma:520`; `ProductionCrew.dayRate` `:497`; `StaffProfile.dayRate` `:2512`; manager-only rule `lib/staffServer.ts:2-3,43-48` |
| Qualifications with expiry dates | **Change** | Only public liability insurance (provider, policy, expiry) is recorded. The directory flags it red when expired and amber within 60 days. Staffing costers check it against the show days. Machine inductions (TWS) have expiry dates but belong to Hub logins. | `schema.prisma:472-475`; `app/crew/CrewView.tsx:50-58,120-121`; `lib/staffingCoster.ts:104` `pliState`; `MachineInduction.expiresAt` `schema.prisma:3280` |
| Documents (certificates) | **New** | You can't upload files against a crew member. The company compliance register has document upload, which could be copied. | `ComplianceDocument` `schema.prisma:3368` |
| Availability | **Change** | TWS profiles have "available from/to" dates. PSG crew have none. The planner shows bookings, not when people say they are free. | `StaffAvailability` `schema.prisma:2528` |
| Past jobs | **Have** (partly) | The directory shows which shows someone was on. Hires, crew jobs and TWS builds are not listed on the person. | `app/api/crew/route.ts:12-15` |
| Ratings | **New** | Nothing. | grep: no rating on any person |
| Private details locked: bank, NI, date of birth, passport, medical, diet, next of kin. Named people only, encrypted, every view logged | **New** | None of these are stored for crew. The nearest thing is supplier bank details. Finance types those in, they are kept apart and every change is logged. They are not encrypted and views are not logged. The Hub can already encrypt things (marketing sign-ins use it). | `SupplierBank` `schema.prisma:4882`, `SupplierBankChange` `:4897`; AES-GCM helper `lib/marketingPostingCore.ts:15-30` |
| Staff (05): hours, lieu, overtime, holiday | **Change** | Holiday booking, approval, allowances and lieu ("time off in lieu") are there. Hours are not. Staff time is logged in half days (clocking rounds to half days at 8 hours a day), so there are no hours, overtime or lieu earned. Sickness isn't a leave type (the mock-up shows it). | `LeaveRequest` `schema.prisma:4566`; kinds `lib/leave.ts:6`; `lib/clocking.ts:6-7`; `TimeEntry.days` `schema.prisma:2608` |
| WTD rules and opt-out status | **New** | Nothing. | — |
| Sign-up (07): public link, status "Sign-up", admin approves, count in submenu | **New** | Nothing for crew. The public newsletter sign-up and the public incident form show how to do a safe, rate-limited public form. | `app/api/marketing/newsletter/signup/route.ts`; public paths list `proxy.ts:117` |
| Qualification warnings at 60, 30 and 0 days; passports, PLI, van MOT and tax | **Change** | The compliance register already sends reminders at 60, 30, 7 and 0 days for company items. Copy that for people. Van MOT and tax aren't recorded anywhere. | `lib/complianceCore.ts:16` `REMIND_DAYS` |

## 2. Plan and book

| Brief item | Status | In plain words | Where (for dev) |
|---|---|---|---|
| Build a job (02): four steps, Details → Crew plan → Pick people → Send | **New** (pieces **Have**) | There's no single wizard. What exists: crew jobs on a hire or show (role, date, times, places, pay), and the staffing coster for shows, which is a roles × days grid with day labels. | `CrewJob` `schema.prisma:3834`; `components/CrewJobs.tsx`; `lib/staffingCoster.ts:1-10` |
| Start from the confirmed quote's crew lines | **Have** for hires, **Have** for shows via the coster | A confirmed hire's crew lines turn into crew jobs. A signed-off staffing coster's rows move across to crewing. | `lib/crewOffers.ts:160` `crewLinesToJobs`; `lib/crewRun.ts`; `lib/costerCrewingServer.ts`; `app/api/costers/[id]/crewing` |
| Start from a template, or copy a past job; save templates from any job | **Change** | Costers have one saved department/position layout, not named templates. Hires can be copied (`copiedFrom`), but crew plans can't. | `lib/staffingCoster.ts:116-165`; `lib/staffingCosterServer.ts:33-45` |
| Crew plan grid: roles × days, day labels, sideways scroll | **Change** | The staffing coster grid already does roles × labelled days, up to 60 days. A cell holds "how much of the day" (1, 0.5), not a headcount with call/finish times. | `lib/staffingCoster.ts:7-9,15` |
| Cell: headcount, call/finish times, ± buttons; click for times, notes, kit | **Change** | Times live on a crew job (one call/finish for the job). A coster run of days has no times per day. | `CrewJob.callTime/endTime` `schema.prisma:3842-3843`; `RunDay` in `lib/crewRun.ts` |
| Add role, add day, night shift, split shift | **Change** | You can add roles and days. Night shifts (finishing after midnight) and split shifts aren't modelled. | — |
| Live summary: shifts, peak people, freelancers v crew, hotels needed, cost at rate card v quote | **Change** | The coster shows cost against what is charged, and the margin. There's no split by worker type or hotels count. | `lib/costerCrewingServer.ts:1-5`; `jobSummary` `lib/crewOffers.ts:200` |
| Warn when rest between shifts is under 9 hours | **New** | No rest check. The clash warnings ("warn, then carry on") are the right pattern to reuse. | `lib/planner.ts:87`; `app/api/crew-offers/[id]/route.ts:24` |
| Job details: venue from Venues, company, PM, crew chief, status, auto job number | **Change** | Crew jobs only have free-text "location". Venues in the directory hold stage door and parking. Hires and jobs have numbers already. There is no crew chief. | `CrewJob.location` `:3849`; `Venue.stageDoorAddress` `schema.prisma:826`, `companyParking` `:830`; `RentalHire.number`; `Job.number` |
| Booking (03): picker shows available, qualified, in date, clashes marked | **Change** | You pick people from the directory and get a clash warning when booking. The picker doesn't filter by qualification or show who's free. Costers show PLI cover against the days. | `components/CrewJobs.tsx:121-122`; `lib/plannerServer.ts` |
| Every job has a Crew Chief role | **New** | Nothing. | grep: no "crew chief" |
| Hotel default by worker type (freelancer booked, crew none plus exception, staff own) | **Change** | Hotel bookings can be made per person on a show, and travel/stay costs per hire. Nothing defaults by type. The coster's default note even says "Hotel accommodation provided with breakfast". | `HotelBooking.crewId` `schema.prisma:442`; `RentalHireCost`; `lib/staffingCoster.ts:14` |
| Send offers by app push, email and SMS; sent log per booking | **Change** | Offers go by email with a private link. People with a Hub login also get them in their notifications (and on WhatsApp if they've opted in). No SMS, no phone push, and no message log beyond "emailed to" and "sent at". | `lib/crewOffers.ts:101` `tellCrew`; `lib/clientPortal.ts:82` `notify`; `lib/whatsapp.ts`; `CrewOffer.emailedTo/sentAt` `schema.prisma:3904-3905` |
| Statuses: Quote, Pencil, Confirmed, Sheet sent, Times confirmed, plus Leave | **Change** (see conflict 2) | Today an offer is Asked, Available, Can't do it, Booked or Released. TWS staffing uses contacted, pencil, booked. | `schema.prisma:3902`; `:2549` |
| Decline means the shift is open again and the PM is told | **Have** (mostly) | A "Can't do it" answer tells whoever set the job up, and the job shows open places. A booked person can't say "I can't make it any more" themselves. | `app/api/crew-offer/[token]/route.ts:26`; `lib/crewOfferPublic.ts` (`canAnswer`) |
| Crew grid (01): people × days, coloured by status, typed rows, clash banner, filters | **Change** | The resource planner already shows staff and crew-directory people across weeks, with bars for shows, hires, crew jobs and leave. Clash days show in red, and there are company filters. It is not coloured by booking status and not typed by worker type. TWS builds aren't on it. | `app/planner/PlannerView.tsx:1-30`; `app/api/planner/route.ts`; `lib/planner.ts` |
| Crew info pack (13): A4 PDF | **Change** | There are per-day call sheets with a PDF and email, built from the show's crew and staff. There's no per-job pack with crew chief, kit, what to wear, travel and hotels. PDFs use jsPDF with the navy header strip. | `app/productions/[id]/tabs/CallSheets.tsx:1-5`; `lib/callSheetPdf.ts`; `lib/exports.ts` (`drawHeaderBar`) |

## 3. Crew app

| Brief item | Status | In plain words | Where (for dev) |
|---|---|---|---|
| Installable mobile web app, 390px | **Change** | The Hub already installs as an app (it has a manifest). Crew see their offer on a phone-friendly page with no login. There is a basic "My crew offers" list for crew who have a login, matched by email. There is no crew home, nav or offline support. | `public/manifest.json`; `app/layout.tsx:28`; `app/crew-offer/[token]/CrewOfferView.tsx`; `app/my-offers/page.tsx` |
| Home (08): upcoming shifts, offers to accept/decline, earnings card | **Change** | The offers list exists. Shifts and earnings don't. | `app/api/my-crew-offers/route.ts` |
| Accepted job (09): artwork, "You're booked", days and calls | **Have** (partly) | The booked page shows the days, call time, the company's logo and colour, and "add to my calendar". There's no artwork. | `CrewOfferView.tsx:47-75`; `lib/crewOfferBrand.ts`; `app/api/crew-offer/[token]/ics` |
| Crew chief "report to" card with Call; PM, stage door, parking, wear | **New** | Only a "Questions? Call" number shows. | `CrewOfferView.tsx:86` |
| Hotel (freelancers/exceptions), travel (van, driver, mileage), how you get paid | **Change** | Pay shows. Hotel and travel don't. | `lib/crewOfferPublic.ts` |
| Who else is on; info pack; add expense; clock in; "I can't make it any more" | **Change** | Add expense is there on the booked page. The other four aren't. Clocking exists only on the TWS workshop tablet, for Hub logins. | `app/crew-offer/[token]/CrewExpenses.tsx`; `lib/clocking.ts`; `app/spaces/[slug]/tablet` |
| Updates when the job changes, and people get a message | **Have** (partly) | Day or pay changes send a "New days" email. The link always shows the latest. | `tellCrew("changed")` `lib/crewOffers.ts:101-110` |
| Earnings, crew (10): next pay day, shifts to check, past self-bill PDFs, expenses | **New** (expenses **Have**) | — | `CrewExpense` `schema.prisma:4793` |
| Earnings, freelancer (11): upload or make an invoice against the PO; sent, approved, paid | **New** | Freelancers email invoices today. Finance's inbox reads them in. | `EmailedInvoice` `schema.prisma` (model `EmailedInvoice`) |
| My time, staff (12) | **New** | Leave has its own page, but nothing shows hours. | `app/leave/LeaveView.tsx` |
| Bottom nav: Shifts, Earnings, Expenses, Leave, Me | **New** | — | — |

## 4. Money

| Brief item | Status | In plain words | Where (for dev) |
|---|---|---|---|
| Rates and costs (06): day/half-day/hour per role and per person | **Change** | There are four rate places today: <ul><li>PSG position day rates (day only)</li><li>Rentals crew rates (pay and charge, by day, hour or job, per space)</li><li>TWS profile day/week/month rates</li><li>The rate on each booking</li></ul> No half-day rate and no per-person PSG rate. | `CrewPayRate` `:520`; `CrewRate` `:3876`; `StaffProfile` `:2512-2514`; `components/CrewPayRates.tsx` |
| Overtime rules | **New** | The rentals rate card has a free-text note only. | `CrewRate.notes` |
| IR35 status per freelancer, with review date | **New** | — | grep: none |
| Reports: crew cost per job v quote, per person, per pay run | **Change** | Costers give charged v paid per show. Hires carry crew cost in the margin. There are no per-person or per-pay-run reports. | `lib/costerCrewingServer.ts`; `lib/crewOffers.ts:134` `syncHireCharge` |
| Self-billing: one invoice per crew member per pay day, from confirmed times and approved expenses | **New** | Approved expenses can already be tied to the invoice that paid them. | `CrewExpense.crewInvoiceId` `schema.prisma:4833` |
| Admin reviews, approves, exports a CSV for the bank | **Have** (for suppliers) | Payment runs already batch approved supplier invoices, mark them paid, send remittances and make a Wise bulk-payment CSV. Crew members aren't suppliers, so they can't go on a run yet. | `lib/paymentRuns.ts`; `lib/paymentRunCore.ts`; `app/api/finance/payment-runs/[id]/wise/route.ts`; `lib/wiseCsv.ts` |
| Self-billing agreement on file, with its date | **New** | — | — |
| Freelancer invoices in the approvals flow; check PO, amount and dates against the booking | **Change** | Emailed freelancer invoices are filed against one of their bookings, with the expected pay shown. They then go to the budget owner to approve. There are no POs for freelancer bookings, so there is no PO check. Dates aren't checked. | `app/api/emailed-invoices/[id]/file-it/route.ts:108-145`; `lib/emailedInvoices.ts:83` `crewBookings`; `lib/purchaseApproval.ts` |
| Leave Xero for later | n/a | The Hub works with Sage 50, not Xero. | — |

## 5. Safe working and after the job

| Brief item | Status | In plain words | Where (for dev) |
|---|---|---|---|
| Rules as settings: maximum day, 9 hours' rest, lunch off over 6 hours, WTD 48-hour average; warn, log overrides | **New** | The warn-then-carry-on pattern exists for clashes. Overrides aren't logged. | `components/CrewJobs.tsx:121` |
| Briefings required before clock-in | **Change** | Shows have a toolbox-talk sign-off (name, signature, agreed briefing/safety) by a public link. It isn't tied to a person or to clocking in. | `ToolboxTalkSignature` `schema.prisma:2039`; `app/toolbox-talk` |
| Ratings: PM or crew chief rates the whole crew, 5 levels, managers only | **New** | — | — |
| Kit to bring per role | **New** | Rentals "kit" means hire stock, not personal tools. | — |
| Leave: full, half day, bank holiday, shown on the grid | **Have** for staff, **New** for crew | Half days and bank holidays are already handled, and leave shows on the planner. Crew and freelancers can't record time off. | `lib/leave.ts:1-5,34`; `schema.prisma:4572-4573` |

## TWS: booking workshop freelancers

| Brief item | Status | In plain words | Where (for dev) |
|---|---|---|---|
| Booking in the TWS space, TWS look | **Have** (look) / **Change** (booking) | The TWS space and its look are built. Build staffing books TWS profiles per department as contacted, pencil or booked, with days. There are no offers or app links for them. | `lib/spaceTheme.ts`; `lib/staffing.ts`; `BuildStaff` `schema.prisma:2541`; `app/spaces/[slug]/staff` |
| Company on each booking and rate ("works for PSG, TWS or both"), "TWS people" filter | **Change** | TWS profiles belong to one company. PSG crew belong to none. | `StaffProfile.entityId` `:2500` |
| Linked accounts: one login for PSG and TWS | **Change** | A TWS profile with an email gets a freelancer login to the workshop. PSG crew are matched to logins only by email. There is no link between a TWS profile and a PSG crew record. | `lib/staffServer.ts:57-70`; `app/api/my-crew-offers/route.ts:1,11` |
| Separation: each company sees only its own rates, bookings and invoices; the other's work shows as "busy" | **Change** | "Companies they can see" limits already apply to shows, jobs and the planner. The workshop planner already shows people's show bookings elsewhere in the Hub as clashes. The crew directory itself isn't limited by company. | `lib/companyScope.ts:11`; `app/api/spaces/[slug]/planner/route.ts:61-66`; `app/api/crew/route.ts:12` |
| Bank holidays greyed out, never offered, not counted | **Change** | The bank holiday list exists and the main planner uses it. | `lib/leave.ts:14`; `app/planner/PlannerView.tsx:8` |
| Workshop jobs: fixed location, 08:00–16:30 with 30 min lunch as settings, week view, accept week by week, no hotel | **Change** | Builds and the workshop planner exist. There's no standard workshop day and no week-by-week offers. | `app/spaces/[slug]/planner/Planner.tsx` |
| Pay: TWS freelancers invoice TWS against a TWS PO, kept apart, cost to the build job | **Change** | Workshop POs and filing an invoice against a PO (cost onto the job) already exist. There are no POs per freelancer booking and no app upload. | `PurchaseOrder` `schema.prisma:2712`; file-it `po` branch |
| Crew app in TWS colours | **Change** | Offer links already wear the company's logo and colour. | `lib/crewOfferBrand.ts` |
| Screens 14–19 | **New** | — | — |

## 6. Switch-over

| Brief item | Status | In plain words | Where (for dev) |
|---|---|---|---|
| Import people, rates, qualifications and future bookings from a TeamTrack CSV, with a dry run and match report | **New** | The Hub has other CSV imports (venues, contacts) to copy from. None has a dry run. We need a real TeamTrack export to map. | `app/api/venues/import/route.ts`; `app/api/productions/[id]/contacts/import/route.ts` |
| Run side by side for one pay run, then switch off | Process | A checklist and an end-of-run comparison report. | — |

---

## Conflicts with how the Hub works now

1. **Three people lists, not one.** These are the PSG crew directory (`Crew`), TWS staff profiles (`StaffProfile`, one company each, with their own rates and logins) and Hub logins (`User`). On top of that, `User.role = "freelancer"` already means "a limited login", not "someone who invoices us".
   *Lean:* make the crew directory the one record for freelancers and crew. Add a worker type, a "works for" company list and an optional login link. Link each TWS profile to it rather than merging (TWS staffing keeps working). Staff stay as Hub logins with type "staff". Don't reuse the word "freelancer" from login roles.
2. **Offer statuses.** Today the flow is "ask who's free" (Asked, Available, Can't do it), then staff book (Booked, Released). TWS uses contacted, pencil, booked. The brief wants Quote, Pencil, Confirmed, Sheet sent, Times confirmed, where crew accept or decline.
   *Lean:* keep the person's reply (available or not) as it is. Add the booking status the brief asks for on top, one set used by PSG and TWS. Map Booked to Confirmed and TWS pencil to Pencil. Keep "Ask who's free" as a step (mock-up 03 has it too).
3. **Pay runs and bank details.** Payment runs are Finance-led batches of supplier invoices on any date Finance picks. Bank details are on the supplier record (Finance-visible, changes logged, not encrypted). The brief wants fixed crew pay days and bank details locked to named people.
   *Lean:* make each self-billed invoice an ordinary purchase invoice to a supplier record linked to the crew member. The existing payment run, Wise file and remittance email then work unchanged. The run's pay day defaults to the next 1st/3rd Friday. Keep bank details in one place (the supplier bank record) and add encryption and a view log there. Don't store them twice.
4. **Approval of crew pay.** Today every supplier invoice is approved by its budget owner before Finance pays (`lib/purchaseApproval.ts`). The brief has one admin approving the whole self-bill run.
   *Lean:* the PM confirming times counts as the owner's approval. Self-bill invoices arrive pre-approved, and Finance approves the run.
5. **Rates.** There are four rate places today (see Stage 4).
   *Lean:* grow the PSG position rates (`CrewPayRate`) into the company rate card: add company, half-day, hour and overtime, plus per-person overrides. Leave the rentals crew rates as the client-charge card for hires. TWS rates stay manager-only, as now.
6. **Time recorded in half days.** Staff time and tablet clocking round to half days at 8 hours (`lib/clocking.ts:6-7`). The brief needs real hours for WTD, overtime, lunch and rest.
   *Lean:* keep the actual clock-in and clock-out times as the record (`ClockEntry` already has both) and work hours out from them. Keep half days for job costing.
7. **Messages: SMS v WhatsApp.** The brief says SMS. Mock-up 03 says "app, email, WhatsApp (their choice)". The Hub has email, in-Hub notifications, WhatsApp (logins who opted in) and Teams. It has no SMS and no phone push.
   *Lean:* launch with email, WhatsApp and app notifications. Add SMS only if Toby wants it (it needs a provider and costs per text).
8. **Hotels.** The coster's default notes promise "Hotel accommodation provided with breakfast" (`lib/staffingCoster.ts:14`). The brief says crew get no hotel.
   *Lean:* change that default text to match the worker type rules.
9. **PDF style.** Hub PDFs use the navy header strip and the white logo. The brief wants the full-colour logo on the info pack.
   *Lean:* follow the brief for the info pack only.
10. **"Crew" permission.** Crew routes are gated by the Productions permission and the Rentals & Crew space today.
    *Lean:* add the Crew area and give it to today's Productions editors and Rentals & Crew staff, so nobody loses access.
11. **Availability means the opposite.** TWS stores the dates someone *is* available. The brief and the grid treat leave and unavailability as blocks.
    *Lean:* store "can't work" blocks for freelancers and crew. Keep TWS's "available" dates as a separate note until the import.

## Decisions only Toby can make (with a suggested default)

| # | Question | Suggested default |
|---|---|---|
| 1 | Who can see private details (bank, NI, date of birth, passport, medical, diet, next of kin)? | Directors plus the Finance people named in Admin. Every view is logged. Medical and diet also shown to the PM of a job the person is booked on. |
| 2 | Where do bank details live? | One place: the supplier bank record Finance already uses, now encrypted and with views logged. |
| 3 | How should the existing crew directory be split into freelancer and crew? | Everyone ticked "Freelance" starts as freelancer. Toby or a PM changes people to crew on a one-page list before the first self-bill run. |
| 4 | SMS: yes or no, and which provider? | No SMS at launch. Use email, WhatsApp and app notifications. Revisit after one month. |
| 5 | Is the crew app a growth of today's offer links and "My crew offers"? | Yes. Crew get a proper Hub login (a new "crew" login type) and the app lives inside the Hub. Private links keep working for anyone without a login. |
| 6 | Self-billing agreement wording, how long it lasts, and VAT | The accountant writes the wording. Each person signs in the app. The date is stored with a review reminder after 12 months. Ask whether any crew are VAT-registered; default is that none are. |
| 7 | Which bank file? | The Wise batch CSV the Hub already makes. |
| 8 | Pay-run cut-off and bank-holiday pay day | As the brief: Monday before pay day; the working day before. |
| 9 | Who approves the self-bill run? | Finance, with admins as cover. |
| 10 | Who gets the new Crew permission? | Everyone who can edit Productions or open Rentals & Crew today. |
| 11 | Who rates crew, and who sees ratings? | PM and crew chief can rate. Only directors and PMs with the Crew permission see ratings. Crew chiefs can't see them. |
| 12 | One PO per freelancer per job, or per booking? | One PO per freelancer per job, numbered like other POs, raised automatically when they are confirmed. |
| 13 | Rules defaults | Maximum day of 12 hours (the mock-ups flag "over 12 hours"). 9 hours' rest. 30 minutes' unpaid lunch on shifts over 6 hours. WTD averaged over 17 weeks. Opt-outs kept as signed records with the date and 3 months' notice. |
| 14 | Can TWS see that a shared freelancer also works for PSG? | Yes, as "Also works for PSG" and "Busy (PSG)", with no PSG rates or job names (as the brief says). |
| 15 | Public sign-up form: who approves, and spam control | Anyone with the Crew permission approves. There's a rate limit and an email check. Private details are asked only after approval, not on the public form. |
| 16 | Sickness for staff (in mock-up 05, not in the brief text) | Add "Sickness" as a leave type that doesn't use up holiday. |
| 17 | TeamTrack export | Toby to get a sample CSV export (people, rates, qualifications, bookings) before Stage 6 is planned. |
| 18 | Job number for a crew job | Use the number of the show, hire or TWS build it's for. Don't create a new number series. |

## Rough size and build order

Sizes: small = about 1 working session, medium = 2–3, large = 4–6.

| Stage | Size | Why |
|---|---|---|
| 0. Foundation: one person record, worker type, Crew permission, pay-day maths | Medium | Touches the crew directory, TWS profiles and logins. Everything else depends on it. |
| 1. People | Large | Locked private details (encryption, view log), qualifications and documents, staff hours/WTD screen, public sign-up. |
| 2. Plan and book | Large | The 4-step wizard and grid are new. The coster grid, crew jobs, offers, clash checks and planner can be reused. Info pack PDF, crew chief and statuses. |
| 3. Crew app | Large | Crew logins, home, job page, earnings screens, nav. It builds on the offer page, expenses and calendar file. |
| 4. Money | Medium–large | Rate card changes are medium. Self-billing reuses payment runs and the Wise file, but needs invoices, PDFs and an agreement. The freelancer PO check extends the existing inbox. |
| 5. Safe working | Medium | Hours from clock times, rest/WTD/lunch rules, ratings, kit, briefings. |
| TWS | Medium | TWS look, staffing, planner, POs and "busy elsewhere" exist. It needs linking, week offers, bank-holiday greying and the TWS invoice screen. |
| 6. Switch-over | Medium | Import with dry run and match report. Depends on a real export. |

**Suggested order:**

1. Stage 0 foundation.
2. Stage 1 People. The Stage 6 people import can run straight after this, so real names are in before booking is tested. Never as seed data.
3. Stage 4a: rates only.
4. Stage 2 Plan and book.
5. Stage 3 Crew app.
6. Stage 4b: self-billing and freelancer POs.
7. Stage 5 Safe working.
8. TWS.
9. Stage 6: bookings import, then one pay run side by side, then switch off TeamTrack.

Rates come before booking because the live summary and the pay both need them. Self-billing comes after the app because crew must confirm their times in the app first.

## Toby's answers (7 Dec 2026)

| # | Decision | Answer |
|---|---|---|
| 1 | Who sees private details | Directors plus the Finance people named in Admin. Medical and diet also shown to the PM of a job the person is on. Every view logged. |
| 2 | Bank details | One place: Finance's supplier bank record, encrypted, views logged. |
| 3 | Splitting the crew list | Ticked "Freelance" starts as freelancer, everyone else as crew; fixed on a one-page list before the first self-bill run. |
| 4 | SMS | No SMS. Offers and changes go by WhatsApp (plus email and app notifications). |
| 5 | Crew app | Grows inside the Hub with a new "crew" login type. Private offer links keep working. |
| 6 | Self-billing agreement | The accountant writes the wording; each person signs in the app; dated, 12-month review reminder. Assume no crew are VAT-registered, with a tick for any who are. |
| 7 | Bank file | The existing Wise batch CSV. |
| 8 | Pay-run cut-off | **Every shift worked up to the Sunday before pay day**, as long as its times are confirmed when the run is made. Bank-holiday pay day moves to the working day before. Both settings. |
| 9 | Who approves the run | Finance, admins as cover. The PM confirming times counts as budget-owner approval. |
| 10 | Crew permission | Everyone who can edit Productions or open Rentals & Crew today. |
| 11 | Ratings | PM and crew chief rate. Only directors and PMs with Crew access see ratings; crew chiefs can't. |
| 12 | Freelancer POs | One PO per freelancer per job, raised automatically on confirmation, updated if their days change. |
| 13 | Safe-working rules (warn, don't block; overrides logged; all settings) | **Maximum day 14 hours. Minimum rest 11 hours. Unpaid break of 1 hour for every 5 hours worked** (so a 10-hour shift loses 2 hours). WTD 48 hours averaged over 17 weeks; opt-outs as signed records with the date and 3 months' notice. |
| 14 | PSG and TWS | Each sees "Also works for PSG/TWS" and "Busy (PSG/TWS)" only; no rates or job names cross over. |
| 15 | Sign-ups | Anyone with Crew access approves. Rate-limited, email checked, private details asked only after approval. |
| 16 | Sickness | Added as a leave type that doesn't use holiday. |
| 17 | TeamTrack export | Toby to get a sample CSV export (people, rates, qualifications, bookings) before Stage 6. |
| 18 | Crew job numbers | Use the show, hire or TWS build number. No new series. |
