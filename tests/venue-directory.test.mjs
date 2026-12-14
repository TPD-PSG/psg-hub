import { run } from "./lib.mjs";
import {
  SECTIONS, parseSection, parseRooms, fromInput, toInput, showMm, showKg, isStale, readChecked, sectionOf, DirectoryInputError,
} from "../lib/venueDirectoryCore.ts";

// Shared venue directory, part 1 (6 Dec 2026): the new venue fields in the Hub, PSG staff editing them directly.
// Field list: docs/VENUE_DIRECTORY_FIELDS.md. Uses its own test venue, removed at the end.
export default () => run("venue-directory", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const throws = fn => { try { fn(); return false; } catch (e) { return e instanceof DirectoryInputError; } };

  // ── The rules ───────────────────────────────────────────────────────────
  const keys = SECTIONS.flatMap(s => s.fields.map(f => `${s.table}.${f.key}`));
  ok(new Set(keys).size === keys.length, "no field is listed twice");
  ok(["details", "getin", "stage", "rigging", "backstage", "safety", "green"].every(k => sectionOf(k)), "every agreed section is there, including safety and sustainability");
  const g = parseSection("getin", { dockHeightMm: 1200, dockType: "level", forkliftOnSite: true });
  ok(g.dockHeightMm === 1200 && g.dockType === "level" && g.forkliftOnSite === true && g.loadingAddress === null, "saving a section keeps what's given and clears the rest");
  ok(throws(() => parseSection("getin", { dockType: "hovercraft" })), "a choice has to be one of the list");
  ok(throws(() => parseSection("getin", { dockHeightMm: 1.5 })) && throws(() => parseSection("getin", { dockHeightMm: -1 })), "sizes are whole millimetres, never negative");
  ok(throws(() => parseSection("getin", { forkliftOnSite: "yes" })), "yes/no fields take true or false");
  ok(throws(() => parseSection("safety", { venueRules: "x".repeat(4001) })), "long notes have a limit");
  ok(parseSection("details", {}).country === "GB" && parseSection("details", { country: "ie" }).country === "IE", "country defaults to GB and is stored in capitals");
  ok(throws(() => parseSection("details", { country: "Ireland" })), "country is the two-letter code");
  ok(throws(() => parseSection("nope", {})), "an unknown section is refused");

  const mm = sectionOf("stage").fields.find(f => f.key === "stageWidthMm");
  const kg = sectionOf("getin").fields.find(f => f.key === "weightLimitKg");
  ok(fromInput(mm, "10.5") === 10500 && toInput(mm, 10500) === "10.5", "the page types metres; the Hub stores millimetres");
  ok(fromInput(kg, "18") === 18000 && toInput(kg, 18000) === "18", "the page types tonnes; the Hub stores kilograms");
  { const barKg = { key: "flyBarLimitKg", label: "Bar weight limit", kind: "kg", inKg: true };
    ok(fromInput(barKg, "500") === 500 && toInput(barKg, 500) === "500", "bar weight limits are typed in kg"); }
  ok(fromInput(mm, "") === null && throws(() => fromInput(mm, "ten")), "an empty box is 'not known'; words are refused");
  ok(showMm(10500) === "10.5 m (34′ 5″)" && showKg(18000) === "18 t" && showKg(500) === "500 kg", "sizes show in metres with feet and inches; weights in tonnes");
  const now = new Date("2027-01-01T00:00:00Z");
  ok(isStale("2024-12-01T00:00:00Z", now) && !isStale("2026-06-01T00:00:00Z", now) && !isStale(null, now), "details checked over two years ago show as possibly out of date");
  ok(JSON.stringify(readChecked("{oops")) === "{}" && readChecked('{"stage":"2026-12-06"}').stage === "2026-12-06", "a damaged checked list reads as empty");

  const rooms = parseRooms([{ name: "DR1", side: "stage_left", capacity: 2, shower: true }, { name: "DR2" }]);
  ok(rooms.length === 2 && rooms[0].side === "stage_left" && rooms[1].shower === null, "dressing rooms keep their order and details");
  ok(throws(() => parseRooms([{ floor: "1" }])) && throws(() => parseRooms([{ name: "A", side: "upstairs" }])) && throws(() => parseRooms("DR1")), "each room needs a name; sides come from the list");
  ok(throws(() => parseRooms(Array.from({ length: 81 }, (_, i) => ({ name: `R${i}` })))), "at most 80 rooms");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const venue = await db.venue.create({ data: { name: "Directory Test Theatre", type: "theatre" } });
  const url = `/api/venues/${venue.id}/directory`;
  const put = (as, body) => as(url, { method: "PUT", body: JSON.stringify(body) });
  try {
    const a = await login(admin.email);
    const c = await login(client.email);
    const f = await login(freelancer.email);
    const m = await login(member.email);

    let d = await json(await a(url));
    ok(d.id === venue.id && d.canEdit === true && d.country === "GB" && d.dressingRooms.length === 0 && d.dropOff === null, "staff open an empty directory record");
    const cd = await json(await c(url));
    ok(cd.id === venue.id && cd.canEdit === false, "clients can read it but not edit");
    ok((await m(url)).status === 200, "anyone who can see productions can read venues");

    ok((await put(c, { section: "stage", values: { stageWidthMm: 9000 } })).status === 403, "a client can't change the directory");
    ok((await put(f, { section: "stage", values: { stageWidthMm: 9000 } })).status === 403, "nor can a freelancer");
    ok((await put(m, { section: "stage", values: { stageWidthMm: 9000 } })).status === 403, "nor staff without the Venues section");

    const before = (await db.venue.findUnique({ where: { id: venue.id } })).updatedAt;
    let r = await put(a, { section: "getin", values: { dockType: "tail_lift", dockHeightMm: 1100, doorWidthMm: 2400, doorHeightMm: 3500, weightLimitKg: 18000, curfew: "Nothing after 23:00", forkliftOnSite: false } });
    d = await json(r);
    ok(r.status === 200 && d.dropOff?.dockType === "tail_lift" && d.dropOff.doorHeightMm === 3500 && d.dropOff.forkliftOnSite === false, "staff save the unloading dock details directly");
    ok(d.checkedAt.getin && Date.now() - new Date(d.checkedAt.getin).getTime() < 60000, "saving marks the section checked today");
    const after = (await db.venue.findUnique({ where: { id: venue.id } })).updatedAt;
    ok(new Date(after) > new Date(before), "the venue counts as changed, so the apps' syncs pick it up");

    r = await put(a, { section: "stage", values: { stageType: "proscenium", stageWidthMm: 11000, prosWidthMm: 9500, wingLeftMm: 4000, rake: true, rakeRatio: "1:24" } });
    d = await json(r);
    ok(r.status === 200 && d.detail?.prosWidthMm === 9500 && d.detail.rakeRatio === "1:24" && Object.keys(d.checkedAt).length === 2, "stage sizes save as numbers, each section checked separately");
    r = await put(a, { section: "green", values: { greenTariff: true, nearestStation: "Birmingham New Street" } });
    d = await json(r);
    ok(r.status === 200 && d.detail.greenTariff === true && d.detail.prosWidthMm === 9500, "saving one section leaves the others alone");
    r = await put(a, { section: "details", values: { aliases: "The Rep\nOld Rep", operator: "Test Group", country: "gb", techSpecDate: "2026-03-01" } });
    d = await json(r);
    ok(r.status === 200 && d.aliases === "The Rep\nOld Rep" && d.techSpecDate.startsWith("2026-03-01"), "other names, operator and tech spec date save on the venue");

    ok((await put(a, { section: "stage", values: { stageWidthMm: "eleven" } })).status === 400, "nonsense sizes are refused with a message");
    ok((await put(a, { section: "stage" })).status === 400 && (await put(a, { section: "attic", values: {} })).status === 400, "a save needs a known section and its values");

    r = await put(a, { section: "rooms", rooms: [{ name: "DR1", floor: "Ground", side: "stage_left", capacity: 2, shower: true, stepFree: true, toStage: "10 m" }, { name: "DR2", floor: "First", capacity: 6 }] });
    d = await json(r);
    ok(r.status === 200 && d.dressingRooms.map(x => x.name).join() === "DR1,DR2" && d.dressingRooms[0].stepFree === true && d.checkedAt.rooms, "staff list the dressing rooms one by one");
    r = await put(a, { section: "rooms", rooms: [{ name: "DR2", capacity: 4 }] });
    d = await json(r);
    ok(r.status === 200 && d.dressingRooms.length === 1 && d.dressingRooms[0].capacity === 4, "saving the list replaces it");
    ok((await put(a, { section: "rooms", rooms: [{ floor: "Ground" }] })).status === 400, "a room with no name is refused");
    ok((await db.venueDressingRoom.count({ where: { venueId: venue.id } })) === 1, "a refused list changes nothing");

    // Night Run still sends only its own drop-off fields: the dock details the Hub added stay
    await db.venueDropOff.update({ where: { venueId: venue.id }, data: { maxVehicle: "18t rigid max", heightLimitMm: 4200 } });
    const dock = await db.venueDropOff.findUnique({ where: { venueId: venue.id } });
    ok(dock.dockType === "tail_lift" && dock.maxVehicle === "18t rigid max", "Night Run's fields and the new dock fields sit side by side");

    // File kinds
    const doc = await db.venueDocument.create({ data: { venueId: venue.id, name: "plan.pdf", mime: "application/pdf", file: "" } });
    r = await a(`/api/venues/${venue.id}/documents`, { method: "PATCH", body: JSON.stringify({ docId: doc.id, kind: "ground_plan" }) });
    ok(r.status === 200 && (await db.venueDocument.findUnique({ where: { id: doc.id } })).kind === "ground_plan", "a file can be marked as the ground plan");
    ok((await a(`/api/venues/${venue.id}/documents`, { method: "PATCH", body: JSON.stringify({ docId: doc.id, kind: "selfie" }) })).status === 400, "file kinds come from the list");
    ok((await a(`/api/venues/${venue.id + 100000}/documents`, { method: "PATCH", body: JSON.stringify({ docId: doc.id, kind: "section" }) })).status === 404, "a file can only be changed on its own venue");
    const list = await json(await a(`/api/venues/${venue.id}/documents`));
    ok(Array.isArray(list) && list[0]?.kind === "ground_plan", "the file list shows each file's kind");

    ok((await a(`/api/venues/${venue.id + 100000}/directory`)).status === 404, "an unknown venue is a 404");
    const page = await (await a("/venues")).text();
    ok(page.includes("Venues"), "the Venues page still opens");
  } finally {
    await db.venue.delete({ where: { id: venue.id } }).catch(() => {});
  }
});
