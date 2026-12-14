# Production riders: plan (14 Dec 2026)

A **Rider** tab on every production, so PSG's technical riders are written, kept, sent and answered in the Hub
instead of Word/PDF files in OneDrive.

## Toby's answers (14 Dec 2026)

PSG's riders all share one layout (Curious Incident V5.0, Prima Facie v5, Inspector Morse HOG v6):
cover (TECHNICAL RIDER, tour, version, date, "please distribute"), the agreement wording, touring company,
running times, crew call (load in / show call / load out, numbers by department), standard pre-set and
provisional schedule, power, LX and sound control positions, special FX and licensing, haulage, scenic,
lighting, sound, video, wardrobe, other information (box office figures, wings clear, trigger warnings,
access, late comers, TMA/BECTU and quotation lines), tour contact list and a notes page.

1. **Start from** PSG's standard template (those sections, standard wording filled in) **or a copy** of
   another show's rider, then edit.
2. **Filled from the Hub:** the tour contact list (from Contacts and the PSG team, ticking who goes on),
   haulage (from the show's Haulage), and the sizes shared with **Tour needs** (fit check), typed once.
3. **Tours:** one rider for the show; each tour stop can add **venue notes** and change **crew-call lines**,
   shown on that venue's own PDF.
4. **Extras, all wanted:** send from the Hub (PDF + a no-login venue link, the stop moves to
   "Rider released" on the Advancing board, a sent log with version); AI reads an uploaded existing rider;
   check against each venue's details; venue replies per section (OK / problem / note) on the link.

Defaults I've chosen (say if any are wrong):
- PSG staff (admin or member) edit and send; anyone who can open the show (client, freelancer on the team)
  can view it and download the PDF.
- The PDF uses the production schedule look: navy bar with the show's logo on the left and PSG's on the right.
- The version goes up when it is sent again after a change (as for production schedules); the cover shows
  the version and date.
- A venue's link shows that venue's version only; it stops working when the show is archived.

## How it fits the Hub

- `Production` (one rider each) and `TourStop` (venue changes, link, replies). A show that isn't a tour has
  one venue (its own `venueId`) treated like a single stop.
- **Tour needs** (`ProductionFitNeeds`) stays the one place for sizes; the rider shows and prints it.
- **Fit check** (`lib/fitCheckCore.checkVenue`) is reused for the venue check.
- **Advancing board** status `rider_released` is set when a stop's rider is sent.
- AI reading reuses `lib/venueDocRead` + `lib/claude.extractJson` like the fit-needs reader.

## Build order

| Stage | What | Done when |
|---|---|---|
| 1 | **Rider basics.** Tables, PSG standard template, start from template or copy, Rider tab: cover, sections (edit, reorder, hide), touring company, running times, crew calls, power | Staff can make and edit a rider; tests |
| 2 | **Filled from the Hub + PDF.** Contact list ticks, haulage fill, Tour needs on the tab, branded PDF download | PDF matches PSG's layout; tests |
| 3 | **Venue changes.** Per tour stop: notes per section and crew-call changes; venue PDF | Each venue's PDF shows its own changes; tests |
| 4 | **Send + venue link.** Email PDF + link to venue contacts, sent log, version bump, Advancing "Rider released", no-login read page | Sent log and link work; tests (no real email) |
| 5 | **Venue replies.** OK / problem / note per section on the link; shown on the Rider tab and Advancing board | PSG sees answers; tests |
| 6 | **Read an existing rider.** Upload PDF/Word; AI fills sections, crew calls, power and Tour needs for checking before saving | Tests with the AI call stubbed out |
| 7 | **Check against venues.** Per stop: fit check result, power asked vs venue power, flying, known venue problems, unanswered problem replies | Flags on the Rider tab and send dialog; tests |

**Built 14 Dec 2026, all committed, not pushed:** stage 1 c8af5d72, stage 2 55361d20, stages 3–5 81b39c21,
stage 6 f1c266fd, stage 7 bd6a157e. Tests: `tests/riders.test.mjs` (99 checks). Migrations 20261231990800 to
20261231991100. The venue link is `/rider/<token>` (public in `proxy.ts`).

Each stage: tests in `tests/riders*.test.mjs`, tsc + eslint on changed files, a What's new note, one commit.
Nothing is pushed without Toby's yes.
