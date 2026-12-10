# Venue directory: the link for every app

Written 6 Dec 2026 (venue directory part 3).

x-over, Night Run and Stagecycle all use this one link to read and change the venue directory. It replaces the two older links, `/api/integrations/night-run/` and `/api/integrations/x-over/`. Those keep working until each app has switched over, then they'll be removed.

**Naming rule:** apps never say the data comes from the PSG Hub. To their users, it's "the venue directory".

Field list and decisions: [VENUE_DIRECTORY_FIELDS.md](VENUE_DIRECTORY_FIELDS.md).

## Signing in

Every request sends two headers:
- `Authorization: Bearer <token>`
- `X-Directory-App: xover | nightrun | stagecycle`

Each app has its own token. It is set on the Hub's server (Railway › Variables) and in the app's own settings.

| App | Hub variable | Notes |
|---|---|---|
| x-over | `XOVER_SYNC_TOKEN` | Already set: the same token as the old link |
| Night Run | `NIGHT_RUN_SYNC_TOKEN` | Already set: the same token as the old link |
| Stagecycle | `STAGECYCLE_SYNC_TOKEN` | New. Make one with `openssl rand -hex 32` |

Other rules:
- A token shorter than 32 characters, or a missing one, is refused.
- Each app has its own rate limit: 600 requests a minute, and 20 bad tokens a minute.

## Supplier places (Night Run only)

Added 6 Dec 2026. The directory also holds workshops, warehouses and suppliers' yards, so Night Run can collect from and deliver to them. Their `type` is `workshop`, `warehouse` or `supplier`.
- Only Night Run sees them. For x-over and Stagecycle they don't exist: they're left out of `ids` and `venues`, a read or change by id gets a 404, and adding one is refused with a 400.
- They have `getin`, `safety` and `green` details. They have no stage, rigging or dressing rooms; those sections come back empty.
- In Night Run they're part of the paid venue directory, the same as venues.
- If PSG staff change a venue's type to or from a supplier place, it appears in or drops out of x-over's and Stagecycle's `ids`, the same as a venue being added or removed.

## Reading

`GET /api/integrations/directory/venues?updatedSince=<ISO>`

Returns `{ serverTime, ids, venues }`.
- `ids` is every venue id there is, so an app can tell when one has been removed.
- `venues` are the ones that changed at or after `updatedSince`, or all of them if it's left out.
- Pass `serverTime` as the next `updatedSince`.

Each venue has:
- `id`, `name`, `type`, `address`, `city`, `postcode`, `country`, `phone`, `email`, `website`, `techSpecUrl`, `capacity`, `techNotes`;
- `techSpecUrl` is a link to the venue's tech spec online (http or https only). Apps can send it in `changes.venue` like the other fields (added 10 Dec 2026, x-over audit PF1).
- `aliases` (one per line), `operator`, `techSpecDate`;
- `contacts`, read-only, as `[{ id, name, role, phone, email }]`;
- `techSpecs`, the text read from the tech spec, as `{ section: { field: text } }`;
- `techSpecFile`, as `{ name, mime }`, or null when there's no file;
- `sections`: `getin`, `stage`, `rigging`, `backstage`, `safety` and `green`. Each lists every field of that section, with null where it isn't known.
- `rooms`, the dressing rooms in order;
- `checkedAt`, as `{ section: ISO }`: when each section was last saved by a person. Treat anything over two years old as possibly out of date.

Units: sizes are in millimetres and weights in kilograms. The field names and choice values are in `lib/venueDirectoryCore.ts`.

Other reads:
- `GET /api/integrations/directory/venues/:id` returns one venue in the same shape.
- `GET /api/integrations/directory/venues/:id/tech-spec` returns the tech spec file.

## Changing

**A new venue:** `POST /api/integrations/directory/venues`

**A change to a venue:** `PATCH /api/integrations/directory/venues/:id`

```json
{
  "changes": {
    "venue": { "name": "…", "phone": "…" },
    "sections": { "getin": { "dockHeightMm": 1200, "curfew": "No unloading after 23:00" } },
    "rooms": [{ "name": "DR1", "floor": "Ground", "side": "stage_left", "capacity": 2, "shower": true }]
  },
  "by": { "name": "Who made it", "email": "their email", "company": "their company" },
  "direct": false
}
```

**What a change can contain:**
- Only the fields sent change. `null` clears a field.
- `rooms` replaces the whole list.
- Unknown fields are refused with a 400 that names them.
- A new venue needs `changes.venue.name`.
- Contacts can't be changed from an app.

**When `direct` is true**, the change goes straight in:
- Send it only for **PSG staff** using the app, e.g. PSG's own company in Night Run, or PSG admins in x-over.
- The response is `{ status: "applied", suggestionId, venueId }`.
- Each section saved counts as checked today.

**Anyone else's change waits** for PSG staff on **Venues › Suggestions** in the Hub:
- The response is `{ status: "pending", suggestionId, venueId }`. For a new venue, `venueId` is null until it's approved.
- Admins get a notification.
- An app that wants to show a new venue at once should keep its own copy until it's approved.

**What happened to a change:**
- `GET /api/integrations/directory/suggestions/:id` returns `{ id, status, venueId, note, decidedAt }`.
  - `status` is one of `pending`, `approved`, `rejected` or `applied`.
  - An app can only see its own changes.
- `GET /api/integrations/directory/suggestions?decidedSince=<ISO>` returns `{ serverTime, suggestions }`: every change from this app approved or turned down since then. Use it to tell the person who sent each one.

## What each app does with it

**Night Run**
- Reads `sections.getin` for the office and the driver app, and uses the vehicle and door sizes for the fit check.
- The venue directory is a **paid extra**, a flat monthly fee per company. Without it, a haulier:
  - sees directory venues by name and town only, with the details locked;
  - keeps its own private venue list, as now.
- Edits from PSG's own company are `direct`. Other hauliers' edits wait for approval.

**x-over**
- Reads everything, and fills a production's dressing room list from `rooms`.
- Customers' edits, including dressing room details, wait for approval in the Hub. x-over's own Venue sync queue in its Admin portal retires once x-over switches over.

**Stagecycle**
- Links each of its venues straight to the directory, not through x-over.
- Reads `sections.green`: green tariff, energy supplier, recycling, nearest station.
