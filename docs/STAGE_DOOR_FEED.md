# PSG Hub people feed

PSG Hub is Stage Door's one source of people. Stage Door calls the Hub; the Hub never calls Stage Door. Read-only:
nothing private (rates, bank, phone, home details) leaves the Hub. Hub side: `lib/stageDoorFeed.ts`
Stage Door side: `stage-door/lib/hub/` (its copy: `stage-door/docs/HUB_PEOPLE_FEED.md`).

## Setup

- Hub: `STAGE_DOOR_SYNC_TOKEN` (64 hex characters: `openssl rand -hex 32`), optional `STAGE_DOOR_TEAM_COMPANIES`
  (Hub company slugs whose own team signs in with Stage Door; default `tws`).
- Stage Door: `HUB_URL` (e.g. https://hub.production-solutions.group) and the same `STAGE_DOOR_SYNC_TOKEN`.
  `CRON_SECRET` guards `POST /api/cron/hub-sync` (run hourly). Admins can also press **Sync now** on People.
- Each Stage Door site has a **PSG Hub company** (e.g. `tws`): team and freelancers of that company land on it.

## Calls (both `Authorization: Bearer <STAGE_DOOR_SYNC_TOKEN>`)

`GET /api/integrations/stage-door/people` →

```json
{ "serverTime": "2026-12-12T17:00:00.000Z",
  "people": [ { "ref": "user:12", "name": "…", "email": "…", "group": "team", "company": "tws",
                "role": "Carpenter", "department": "carpentry", "bookedUntil": null, "photoVersion": "u1797…" } ] }
```

- `group`: `team` = staff logins (admin/member, not deactivated) whose home company is in STAGE_DOOR_TEAM_COMPANIES;
  `freelancer` = that company's staff profiles booked on a build **today** (a BuildStaff `booked` whose dates include
  today, or a week offer accepted for this week whose dates include today), unless already in the team;
  `psg_staff` = every other staff login (signs in at any site); `psg_crew` = PSG crew and freelancers (Crew, works
  for PSG or both) booked **today** on a crewing job at a Stage Door site: a TWS hire, or a job whose location,
  delivery address or venue names one of STAGE_DOOR_SITE_PLACES (Hub setting; default TWS, PSG Storage, PSG Stoke,
  Cockshute, ST4 7AW). Runs of days count only on their booked days. Dates are London's.
  `unbooked` = every other TWS staff profile and PSG crew member, not booked today: the tablet never lists them,
  but they can find their own name to sign in when popping in.
- Freelancers and crew only show on the days they're booked (decision 12 Dec 2026), so Stage Door syncs early each
  morning and through the day (the hub-sync job).
- `department`: the Hub's key (carpentry, fabrication, scenic, props, crew). Stage Door maps fabrication → Metal and
  crew → Office and stores.
- `photoVersion` changes whenever the photo does; null = no photo. A team member without a Hub avatar uses the photo
  on their TWS staff profile.

`GET /api/integrations/stage-door/photo?ref=user:12` (or `staff:N`, `crew:N`) → the image (JPEG, PNG or WebP), only for someone the feed lists.
Stage Door makes it a 400 px square JPEG and stores its own copy, so the tablet can show it offline.

Anyone missing from a sync is marked inactive in Stage Door (kept for past sign-in and roll call records).

## Today's visits (12 Dec 2026)

`GET /api/integrations/stage-door/visits` (same bearer token) →
`{ serverTime, visits: [{ ref: "jobvisit:N", visitorRef: "contact:N" | null, site: "tws", name, company, role, build, hostRef, hostName, notes, photoVersion }] }`

- Visits booked today (London's date) on the team companies' builds (build page › Design & contacts › Visits to the
  workshop). Cancelled builds are left out.
- `hostRef` / `hostName`: the build's PM (`user:N`), else a workshop manager of the build's company, else null.
- A visitor who is one of the build's contacts with a Hub login (matched by email) has `photoVersion`; their photo is
  `GET /api/integrations/stage-door/photo?ref=jobvisit:N`, only while the visit is today.

## Contractors and their insurance (12 Dec 2026)

`GET /api/integrations/stage-door/contractors` → `{ serverTime, contractors: [{ ref: "supplier:12", name,
insurer, cover, insuranceExpiry: "2027-01-03" | null }] }`.

Suppliers in the **contractor** category, plus any other supplier with an insurance date (set on the supplier in
Suppliers › Edit › Public liability insurance). No contact or bank details are sent. Stage Door suggests these
names when a contractor signs in on the tablet, warns if the company's insurance has run out, and lists insurance
running out in the next 30 days on the duty manager's dashboard.
