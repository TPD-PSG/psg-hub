// Venue directory part 3 (6 Dec 2026): one link for every app, and one suggestions queue in the Hub.
// Needs XOVER_SYNC_TOKEN and NIGHT_RUN_SYNC_TOKEN (32+ chars) set for the dev server and the tests, like the
// older sync tests. Uses its own venues, removed at the end.
import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

const XO = process.env.XOVER_SYNC_TOKEN ?? "";
const NR = process.env.NIGHT_RUN_SYNC_TOKEN ?? "";
const API = "/api/integrations/directory";

export default () => run("venue-directory-api", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  if (XO.length < 32 || NR.length < 32) {
    results.push("FAIL  venue-directory-api needs XOVER_SYNC_TOKEN and NIGHT_RUN_SYNC_TOKEN (32+ chars) set for the dev server and the tests");
    return;
  }
  const [, client, , admin] = users;
  const ip = `test-${crypto.randomBytes(6).toString("hex")}`;
  const call = (app, token, path, init = {}) => fetch(BASE + API + path, {
    ...init, redirect: "manual",
    headers: { "x-forwarded-for": ip, "Content-Type": "application/json", ...(app ? { "X-Directory-App": app } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) },
  });
  const xo = (path, init) => call("xover", XO, path, init);
  const nr = (path, init) => call("nightrun", NR, path, init);
  const json = r => r.json().catch(() => ({}));
  const by = { name: "Test Person", email: "test-person@example.test", company: "Test Touring Co" };
  const created = [];

  try {
    const venue = await db.venue.create({ data: {
      name: "Directory API Test Theatre", type: "theatre", postcode: "ZZ9 9ZZ", capacity: 900,
      techSpecs: JSON.stringify({ stage: { "Stage Width": "12m" } }),
      techSpecFile: Buffer.from("%PDF-1.4 test").toString("base64"), techSpecName: "Spec.pdf", techSpecMime: "application/pdf",
      dropOff: { create: { maxVehicle: "18t rigid max", dockType: "level", dockHeightMm: 1200 } },
      detail: { create: { stageWidthMm: 12000, greenTariff: true } },
      dressingRooms: { create: [{ name: "DR1", capacity: 2, position: 0 }] },
    } });
    created.push(venue.id);

    // ── Signing in ────────────────────────────────────────────────────────
    ok((await call(null, XO, "/venues")).status === 400, "an app must say who it is");
    ok((await call("xover", "x".repeat(40), "/venues")).status === 401, "a wrong token is refused");
    ok((await call("xover", NR, "/venues")).status === 401, "one app's token doesn't work for another");
    ok((await call("stagecycle", process.env.STAGECYCLE_SYNC_TOKEN || "y".repeat(40), "/venues")).status === (process.env.STAGECYCLE_SYNC_TOKEN?.length >= 32 ? 200 : 401), "Stagecycle needs its own token");
    const a = await login(admin.email);
    ok((await a(API + "/venues")).status !== 200, "a Hub login can't use the app link");

    // ── Reading ───────────────────────────────────────────────────────────
    let r = await xo("/venues");
    let d = await json(r);
    const mine = d.venues?.find(v => v.id === venue.id);
    ok(r.status === 200 && d.ids.includes(venue.id) && typeof d.serverTime === "string", "apps get every venue id and the server time");
    ok(mine && mine.sections.getin.dockHeightMm === 1200 && mine.sections.getin.maxVehicle === "18t rigid max" && mine.sections.stage.stageWidthMm === 12000 && mine.sections.green.greenTariff === true, "each venue carries every section");
    ok(mine && mine.sections.getin.curfew === null && "permits" in mine.sections.getin, "fields not known yet come as null, so apps see the full list");
    ok(mine && mine.rooms.length === 1 && mine.rooms[0].name === "DR1" && !("venueId" in mine.rooms[0]), "dressing rooms come in order, without Hub-only columns");
    ok(mine && mine.techSpecFile?.name === "Spec.pdf" && mine.techSpecs?.stage?.["Stage Width"] === "12m", "the tech spec text and file details come too");
    ok(mine && !("sizesToCheck" in mine) && !("techSpecFileKey" in mine) && !("notes" in mine), "Hub-only details stay in the Hub");
    const since = d.serverTime;
    d = await json(await nr(`/venues?updatedSince=${encodeURIComponent(since)}`));
    ok(!d.venues.some(v => v.id === venue.id), "updatedSince leaves out venues that haven't changed");
    await db.venueDressingRoom.updateMany({ where: { venueId: venue.id }, data: { notes: "Up one flight" } });
    d = await json(await nr(`/venues?updatedSince=${encodeURIComponent(since)}`));
    ok(d.venues.some(v => v.id === venue.id), "a change to a dressing room alone counts as a change");
    ok((await nr("/venues?updatedSince=yesterday")).status === 400, "a bad date is refused");
    ok((await json(await xo(`/venues/${venue.id}`))).sections?.stage?.stageWidthMm === 12000, "one venue can be read on its own");
    ok((await xo(`/venues/${venue.id}/tech-spec`)).status === 200, "the tech spec file can be fetched");

    // ── Changes from PSG staff go straight in ──────────────────────────────
    r = await nr(`/venues/${venue.id}`, { method: "PATCH", body: JSON.stringify({ direct: true, by, changes: { sections: { getin: { curfew: "No unloading after 23:00", doorWidthMm: 2400 } } } }) });
    d = await json(r);
    let dock = await db.venueDropOff.findUnique({ where: { venueId: venue.id } });
    ok(r.status === 200 && d.status === "applied" && dock.curfew === "No unloading after 23:00" && dock.doorWidthMm === 2400, "a direct change from PSG staff goes straight in");
    ok(dock.dockHeightMm === 1200 && dock.maxVehicle === "18t rigid max", "only the fields sent change");
    const checked = JSON.parse((await db.venue.findUnique({ where: { id: venue.id } })).checkedAt ?? "{}");
    ok(!!checked.getin, "a direct change marks the section checked");
    ok((await db.venueSuggestion.findUnique({ where: { id: d.suggestionId } }))?.status === "applied", "direct changes are logged too");

    // ── Everyone else's wait ───────────────────────────────────────────────
    r = await xo(`/venues/${venue.id}`, { method: "PATCH", body: JSON.stringify({ by, changes: { venue: { phone: "01234 567890" }, sections: { backstage: { greenRoom: "Ground floor" } }, rooms: [{ name: "DR1", capacity: 3, shower: true }, { name: "DR2", capacity: 6 }] } }) });
    d = await json(r);
    const pendingId = d.suggestionId;
    ok(r.status === 200 && d.status === "pending" && (await db.venueDressingRoom.count({ where: { venueId: venue.id } })) === 1 && !(await db.venueDetail.findUnique({ where: { venueId: venue.id } })).greenRoom, "a customer's change waits and changes nothing yet");
    ok((await xo(`/suggestions/${pendingId}`)).status === 200 && (await json(await xo(`/suggestions/${pendingId}`))).status === "pending", "the app can see its change is waiting");
    ok((await nr(`/suggestions/${pendingId}`)).status === 404, "another app can't see it");

    r = await xo("/venues", { method: "POST", body: JSON.stringify({ by, changes: { venue: { name: "Directory API New Venue", city: "Testtown", postcode: "ZZ8 8ZZ" }, sections: { stage: { stageWidthMm: 9000 } } } }) });
    d = await json(r);
    const newId = d.suggestionId;
    ok(r.status === 201 && d.status === "pending" && d.venueId === null && !(await db.venue.findFirst({ where: { name: "Directory API New Venue" } })), "a new venue from a customer waits too");

    // ── Refused changes ────────────────────────────────────────────────────
    const patch = body => xo(`/venues/${venue.id}`, { method: "PATCH", body: JSON.stringify(body) });
    ok((await patch({ by, changes: { venue: { colour: "red" } } })).status === 400, "unknown venue fields are refused");
    ok((await patch({ by, changes: { sections: { stage: { stageWidth: 9 } } } })).status === 400, "unknown section fields are refused");
    ok((await patch({ by, changes: { sections: { attic: {} } } })).status === 400, "unknown sections are refused");
    ok((await patch({ by, changes: { sections: { getin: { dockType: "hovercraft" } } } })).status === 400, "choices must be from the list");
    ok((await patch({ by, changes: { rooms: [{ floor: "1" }] } })).status === 400, "rooms need names");
    ok((await patch({ changes: { venue: { phone: "1" } } })).status === 400, "a change must say who made it");
    ok((await patch({ by, changes: {} })).status === 400, "an empty change is refused");
    ok((await xo("/venues", { method: "POST", body: JSON.stringify({ by, changes: { venue: { city: "X" } } }) })).status === 400, "a new venue needs a name");
    ok((await xo(`/venues/${venue.id + 100000}`, { method: "PATCH", body: JSON.stringify({ by, changes: { venue: { phone: "1" } } }) })).status === 404, "an unknown venue is a 404");

    // ── The queue in the Hub ───────────────────────────────────────────────
    const c = await login(client.email);
    ok((await c("/api/venues/suggestions")).status === 403, "clients can't see the queue");
    d = await json(await a("/api/venues/suggestions"));
    const row = d.pending?.find(s => s.id === pendingId);
    ok(row && row.app === "x-over" && row.company === "Test Touring Co" && row.lines.some(l => l.label === "Phone" && l.to === "01234 567890") && row.lines.some(l => l.label === "Green room"), "staff see each suggestion line by line, with who sent it");
    ok(row && row.lines.some(l => l.part === "Dressing rooms" && /DR2/.test(l.to)), "room list changes show before and after");
    ok(d.pending.some(s => s.id === newId && s.isNew), "new venues are marked as new");
    ok((await c(`/api/venues/suggestions/${pendingId}`, { method: "POST", body: JSON.stringify({ approve: true }) })).status === 403, "clients can't approve");

    r = await a(`/api/venues/suggestions/${pendingId}`, { method: "POST", body: JSON.stringify({ approve: true }) });
    const detail = await db.venueDetail.findUnique({ where: { venueId: venue.id } });
    const rooms = await db.venueDressingRoom.findMany({ where: { venueId: venue.id }, orderBy: { position: "asc" } });
    ok(r.status === 200 && detail.greenRoom === "Ground floor" && rooms.map(x => `${x.name}:${x.capacity}`).join() === "DR1:3,DR2:6" && (await db.venue.findUnique({ where: { id: venue.id } })).phone === "01234 567890", "approving applies the change");
    ok((await a(`/api/venues/suggestions/${pendingId}`, { method: "POST", body: JSON.stringify({ approve: false }) })).status === 409, "a suggestion can only be decided once");

    r = await a(`/api/venues/suggestions/${newId}`, { method: "POST", body: JSON.stringify({ approve: true }) });
    d = await json(r);
    const made = d.venueId ? await db.venue.findUnique({ where: { id: d.venueId }, include: { detail: true } }) : null;
    if (made) created.push(made.id);
    ok(r.status === 200 && made?.name === "Directory API New Venue" && made.detail?.stageWidthMm === 9000, "approving a new venue adds it to the directory");

    r = await xo(`/venues/${venue.id}`, { method: "PATCH", body: JSON.stringify({ by, changes: { venue: { website: "https://example.test" } } }) });
    const turnId = (await json(r)).suggestionId;
    r = await a(`/api/venues/suggestions/${turnId}`, { method: "POST", body: JSON.stringify({ approve: false, note: "That's the box office site" }) });
    ok(r.status === 200 && !(await db.venue.findUnique({ where: { id: venue.id } })).website, "turning one down changes nothing");

    // ── The tech spec link (x-over audit PF1) ──────────────────────────────
    ok((await xo(`/venues/${venue.id}`, { method: "PATCH", body: JSON.stringify({ by, changes: { venue: { techSpecUrl: "javascript:alert(1)" } } }) })).status === 400, "a tech spec link must be a web link");
    r = await xo(`/venues/${venue.id}`, { method: "PATCH", body: JSON.stringify({ by, changes: { venue: { techSpecUrl: "https://example.test/spec.pdf" } } }) });
    const linkId = (await json(r)).suggestionId;
    d = await json(await a("/api/venues/suggestions"));
    ok(d.pending?.find(s => s.id === linkId)?.lines.some(l => l.label === "Tech spec link" && l.to === "https://example.test/spec.pdf"), "a tech spec link change waits in the queue, labelled");
    await a(`/api/venues/suggestions/${linkId}`, { method: "POST", body: JSON.stringify({ approve: true }) });
    ok((await json(await xo(`/venues/${venue.id}`))).techSpecUrl === "https://example.test/spec.pdf", "once approved, the apps get the link");
    d = await json(await xo(`/suggestions?decidedSince=${encodeURIComponent(new Date(Date.now() - 600000).toISOString())}`));
    const back = Object.fromEntries((d.suggestions ?? []).map(s => [s.id, s]));
    ok(back[pendingId]?.status === "approved" && back[turnId]?.status === "rejected" && back[turnId]?.note === "That's the box office site", "the app hears what was decided, with the note, to tell the person");
    ok(back[newId]?.venueId === made?.id, "and the new venue's id once it's in");
    ok(!(await json(await nr(`/suggestions?decidedSince=${encodeURIComponent(new Date(Date.now() - 600000).toISOString())}`))).suggestions.some(s => s.id === pendingId), "each app only hears about its own");
    ok((await db.notification.count({ where: { kind: "venue_suggestion", userId: admin.id, createdAt: { gte: new Date(Date.now() - 600000) } } })) >= 2, "admins are told when something is waiting");

    // ── Supplier places: Night Run only (6 Dec 2026) ──────────────────────
    const supplier = await db.supplier.create({ data: { name: "Directory API Test Supplier" } });
    try {
      const yard = await db.venue.create({ data: { name: "Directory API Test Workshop", type: "workshop", dropOff: { create: { dockType: "level" } } } });
      created.push(yard.id);
      d = await json(await nr("/venues"));
      ok(d.ids.includes(yard.id) && d.venues.find(v => v.id === yard.id)?.type === "workshop", "Night Run gets workshops, warehouses and suppliers' yards");
      d = await json(await xo("/venues"));
      ok(!d.ids.includes(yard.id) && !d.venues.some(v => v.id === yard.id) && d.ids.includes(venue.id), "x-over doesn't see them at all, only performance venues");
      ok((await xo(`/venues/${yard.id}`)).status === 404 && (await xo(`/venues/${yard.id}`, { method: "PATCH", body: JSON.stringify({ by, changes: { venue: { phone: "01" } } }) })).status === 404, "and can't read or change one by its id");
      ok((await xo("/venues", { method: "POST", body: JSON.stringify({ by, changes: { venue: { name: "Directory API Sneaky Yard", type: "warehouse" } } }) })).status === 400, "x-over can't add one");
      r = await nr(`/venues/${yard.id}`, { method: "PATCH", body: JSON.stringify({ by, direct: true, changes: { venue: { type: "warehouse" }, sections: { getin: { curfew: "No collections after 17:00" } } } }) });
      const yardNow = await db.venue.findUnique({ where: { id: yard.id }, include: { dropOff: true } });
      ok(r.status === 200 && yardNow.type === "warehouse" && yardNow.dropOff.curfew === "No collections after 17:00", "Night Run's own staff can change one directly");
      r = await a(`/api/venues/${yard.id}`, { method: "PUT", body: JSON.stringify({ supplierId: supplier.id }) });
      ok(r.status === 200 && (await json(await a(`/api/venues/${yard.id}`))).supplier?.name === "Directory API Test Supplier", "PSG staff can link a place to its supplier in Finance");
      await a(`/api/venues/${yard.id}`, { method: "PUT", body: JSON.stringify({ supplierId: "nonsense" }) });
      ok((await db.venue.findUnique({ where: { id: yard.id } })).supplierId === null, "a bad supplier id unlinks rather than breaking");
      await a(`/api/venues/${yard.id}`, { method: "PUT", body: JSON.stringify({ supplierId: supplier.id }) });
      await db.supplier.delete({ where: { id: supplier.id } });
      ok((await db.venue.findUnique({ where: { id: yard.id } }))?.supplierId === null, "removing the supplier keeps the place, just unlinked");
    } finally {
      await db.supplier.deleteMany({ where: { id: supplier.id } }).catch(() => {});
    }
  } finally {
    await db.notification.deleteMany({ where: { kind: "venue_suggestion", title: { contains: "Directory API" } } }).catch(() => {});
    await db.venueSuggestion.deleteMany({ where: { byEmail: "test-person@example.test" } }).catch(() => {});
    for (const id of created) await db.venue.delete({ where: { id } }).catch(() => {});
  }
});
