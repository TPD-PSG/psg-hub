# Shared venue directory: field list

Written 6 Dec 2026 for Toby to tick before anything is built.

**Agreed so far**
- The PSG Hub is the master venue list.
- PSG staff edit directly, in the Hub or in Night Run. Edits from x-over customers still go through the approval queue.
- Stagecycle links straight to the Hub, not through x-over.
- No app ever says the data comes from the PSG Hub. It's "the venue directory".

**How to read the tables**
- **Hub now** says what the Hub holds today:
  - ✓ = a proper field;
  - *text* = only a line of free text in the tech spec;
  - **new** = not held anywhere yet;
  - a named app = only that app holds it.
- **Used by** lists the apps that use the field: H = Hub, X = x-over, N = Night Run, S = Stagecycle.
- Sizes are stored as numbers in millimetres, with the original text kept beside them. Imperial is shown as well where useful.
- Tick **Keep**, or cross a line out.

---

## 1. Details

| Keep | Field | Hub now | Used by |
|---|---|---|---|
| [ ] | Name | ✓ | H X N S |
| [ ] | Type (theatre, arena, outdoor, club, conference, warehouse, other) | ✓ | H N S |
| [ ] | Address, town, postcode, country | ✓ (country: Night Run, x-over) | H X N S |
| [ ] | Phone, email, website | ✓ | H X N |
| [ ] | Capacity (seats) | ✓ | H X |
| [ ] | Other names (e.g. old names, "the Palladium"), to stop duplicates | **new** | all |
| [ ] | Owner or operator group (ATG, Trafalgar, Ambassadors…) | **new** | H X |
| [ ] | Notes | ✓ | all |

## 2. Contacts

| Keep | Field | Hub now | Used by |
|---|---|---|---|
| [ ] | Name, role, phone, email, notes | ✓ | H X N |
| [ ] | Contact role list: technical manager, stage door, get-in or dock, box office, marketing, general manager | role is free text | H X N |
| [ ] | "On the day" contact for deliveries | **new** | N |

## 3. Getting in: unloading dock (Night Run)

| Keep | Field | Hub now | Used by |
|---|---|---|---|
| [ ] | Loading address and postcode (if not the front address) | ✓ | H N |
| [ ] | what3words: dock or gate | ✓ | H N |
| [ ] | what3words: stage door, parking | Night Run only | N X |
| [ ] | Access times (when trucks can arrive and unload) | ✓ | H N |
| [ ] | Curfew and noise limits | **new** | N |
| [ ] | Largest vehicle (text, e.g. "13.6m artic") | ✓ | H N |
| [ ] | Road limits: height, width (mm) | ✓ | H N |
| [ ] | Road limits: weight (tonnes), length (m) | **new** | N |
| [ ] | Dock type: level dock, tailgate lift needed, street level, ramp | **new** (in dock notes) | N H |
| [ ] | Dock height (mm) | *text* | N H |
| [ ] | Number of bays or trucks at once | *text* ("Truck Capacity") | N |
| [ ] | Get-in door width and height (mm) | *text* ("Access Width/Height") | N H X |
| [ ] | Lift: door size, floor size, weight limit | *text* ("Freight Elevator") | N H |
| [ ] | Push distance dock to stage (m), and stage level / up / down | **new** (in unloading notes) | N H |
| [ ] | Ground surface, ramps, stairs | text (unloading notes) | N |
| [ ] | Forklift on site | ✓ | H N |
| [ ] | Where the truck waits or parks; overnight parking | ✓ (parking notes) | H N |
| [ ] | Permits or booking needed (suspension, council permit, dock booking) | **new** | N |
| [ ] | Low-emission or permit zone (ULEZ, CAZ, DVS) | ✓ | H N |
| [ ] | Dock notes | ✓ | H N |

## 4. Stage (fit check)

| Keep | Field | Hub now | Used by |
|---|---|---|---|
| [ ] | Stage type (proscenium, thrust, in the round, flat floor) | *text* | H X |
| [ ] | Stage width and depth (mm); depth to setting line | *text* | H X |
| [ ] | Proscenium width and height (mm) | *text* | H X |
| [ ] | Wing width stage left and stage right (mm) | *text* | H X |
| [ ] | Grid height, fly tower height (mm) | *text* | H X |
| [ ] | Rake (yes/no, ratio) | **new** | H X |
| [ ] | Stage floor (surface, can we screw into it) and floor load | **new** | H |
| [ ] | Orchestra pit (size, can it be covered) | *text* | H X |
| [ ] | Crossover (behind or under) | *text* | H X |

## 5. Rigging, power, lighting and sound

| Keep | Field | Hub now | Used by |
|---|---|---|---|
| [ ] | Flying: counterweight or motors, number of bars, bar length, spacing, weight limit | *text* | H X |
| [ ] | Power: supplies for lighting, sound and automation (amps, phase, connectors) | **new** | H S |
| [ ] | House lighting, sound, comms, show relay, CCTV | *text* | H X |
| [ ] | Masking: legs, borders, blacks, cyc, gauze | *text* | H X |

## 6. Backstage and dressing rooms (x-over)

**Dressing rooms: one row per room**

| Keep | Field | Hub now | Used by |
|---|---|---|---|
| [ ] | Room name or number | *text* (count only) | X H |
| [ ] | Floor and side (stage left or right) | x-over only, per show | X |
| [ ] | How many people it takes | x-over only, per show | X |
| [ ] | Shower, toilet, sink in the room | **new** | X |
| [ ] | Step-free access | **new** (x-over "access" text) | X |
| [ ] | Distance or time to the stage | **new** | X |
| [ ] | Room notes | **new** | X |

**The rest of backstage**

| Keep | Field | Hub now | Used by |
|---|---|---|---|
| [ ] | Number of principal and chorus rooms, total showers | *text* | X H |
| [ ] | Quick-change areas | x-over only (stage manager notes, per company) | X |
| [ ] | Wardrobe: where it is, washers, dryers, irons, rails | *text* | X H |
| [ ] | Green room, band room, production office, stage management office | **new** | X |
| [ ] | Stage door address and phone | x-over only | X N |
| [ ] | Wi-fi for company | **new** | X |
| [ ] | Accessible routes backstage | x-over only | X |
| [ ] | Local area: food, gyms, physio, late-night transport | x-over only | X |
| [ ] | Parking for company and crew | x-over only | X N |

**This stays private to each x-over company and is not part of the directory:** who is in which room for a show, and the company's own stage management notes.

## 7. Health and safety

| Keep | Field | Hub now | Used by |
|---|---|---|---|
| [ ] | First aid, fire exits, evacuation, risk assessment | *text* | H X |
| [ ] | Venue rules (haze, pyro, naked flame, working at height) | **new** | H X |

## 8. Sustainability (Stagecycle)

| Keep | Field | Hub now | Used by |
|---|---|---|---|
| [ ] | Energy supplier or green tariff (yes/no) | **new** | S |
| [ ] | Recycling and waste collection at the dock | **new** | S N |
| [ ] | Nearest rail station or public transport | **new** | S X |

## 9. Files

| Keep | Field | Hub now | Used by |
|---|---|---|---|
| [ ] | Tech spec file (PDF), with a date | ✓ (one file) | H X |
| [ ] | Other files: ground plan, section, dressing room plan, get-in photos | ✓ (venue documents, Hub only) | H X N |
| [ ] | "Checked on" date for each section, so old details show as old | **new** | all |

---

## Toby's answers (6 Dec)

1. **Sections 7 and 8:** both in the first version.
2. **Dressing rooms:** x-over customers can suggest room details through the approval queue.
3. **Night Run:** the venue directory is a paid extra.
   - It's a **flat monthly fee** per company.
   - Without it, a haulier keeps its own private venue list and sees directory venues by **name and town only, with the details locked**.
   - With it, edits from other hauliers go through approval. PSG's own account always has it, free.

## Build order once ticked

1. **Hub:** add the new fields and convert the text sizes to numbers. A list of anything it couldn't read clearly goes to staff to check.
2. **Hub:** one directory link for all apps, replacing the two separate syncs. Then the merge tool for duplicates.
3. **Night Run:** switch to the new link and show the dock details in the office and the driver app.
4. **x-over:** switch to the new link and fill each production's dressing room list from the venue.
5. **Stagecycle:** link straight to the Hub.
6. **Fit check:** in the Hub first, then in the apps.
