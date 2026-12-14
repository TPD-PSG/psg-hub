import { run } from "./lib.mjs";
import { venueLookAlike, supplierLookAlike, contactLookAlike, venueMatches, pairsOf, venueKey, phoneKey } from "../lib/lookAlikeCore.ts";

// Duplicate check (14 Dec 2026): look-alike venues, suppliers and contacts
export default () => run("look-alikes", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const crew = users.find(u => u.role !== "admin" && u.role !== "member");
  // ── The rules ──
  ok(venueKey("The Lyceum Theatre") === venueKey("Lyceum") && venueKey("Grand Opera House") === "grand", "venue names ignore The, Theatre, Opera House and the like");
  ok(!!venueLookAlike({ id: 1, name: "Lyceum Theatre", city: "Sheffield" }, { id: 2, name: "The Lyceum", city: "Sheffield" }), "The Lyceum and Lyceum Theatre in the same town match");
  ok(!venueLookAlike({ id: 1, name: "Grand Theatre", city: "Leeds" }, { id: 2, name: "Grand Theatre", city: "Wolverhampton" }), "two Grand Theatres in different towns don't");
  ok(venueLookAlike({ id: 1, name: "New Wimbledon Theatre", postcode: "SW19 1QG" }, { id: 2, name: "Wimbledon", postcode: "sw191qg" }) === "same postcode and name", "same postcode, written differently");
  ok(!!venueLookAlike({ id: 1, name: "Old Vic", city: "London", aliases: "The Old Vic\nVic" }, { id: 2, name: "Vic", city: "London" }), "other names count");
  ok(!!venueLookAlike({ id: 1, name: "Palace Theatre Manchester", city: "Manchester" }, { id: 2, name: "Pallace Theatre Manchester", city: "Manchester" }), "a typo still matches");
  ok(supplierLookAlike({ id: 1, name: "ZZ Hire Ltd" }, { id: 2, name: "ZZ Hire Limited" }) === "same name" && supplierLookAlike({ id: 1, name: "A", email: "x@ex.test, y@ex.test" }, { id: 2, name: "B", email: "Y@ex.test" }) === "same email", "suppliers: same name apart from Ltd, or a shared email");
  ok(phoneKey("+44 (0)7700 900123") !== "" && supplierLookAlike({ id: 1, name: "Aaa", phone: "07700 900123" }, { id: 2, name: "Bbb", phone: "+44 7700 900123" }) === "same phone", "phone numbers match with or without +44");
  ok(contactLookAlike({ id: 1, name: "Sam", email: "sam@ex.test", where: "client:1" }, { id: -4, name: "Samuel", email: "SAM@ex.test", where: "venue:2" }) === "same email" && !contactLookAlike({ id: 1, name: "Sam Smith", where: "client:1" }, { id: 2, name: "Sam Smith", where: "client:2" }), "contacts: same email anywhere; same name only at the same place");
  ok(pairsOf([{ id: 2, name: "ZZ Hire" }, { id: 1, name: "ZZ Hire Ltd" }, { id: 3, name: "Other" }], supplierLookAlike, new Set()).length === 1 && pairsOf([{ id: 2, name: "ZZ Hire" }, { id: 1, name: "ZZ Hire Ltd" }], supplierLookAlike, new Set(["1:2"])).length === 0, "pairs, minus ones marked not the same");
  ok(venueMatches({ name: "Lyceum", city: "Sheffield" }, [{ id: 7, name: "Lyceum Theatre", city: "Sheffield" }], 7).length === 0 && venueMatches({ name: "Ly", city: "" }, [{ id: 7, name: "Ly" }]).length === 0, "the form leaves out the venue being edited, and names too short to tell");

  // ── The Hub ──
  const made = { venues: [], sups: [] };
  const before = await db.setting.findUnique({ where: { key: "lookAlikes.notSame.venues" } });
  try {
    const a = await login(admin.email), m = await login(member.email);
    made.venues.push((await db.venue.create({ data: { name: "ZZ Lookalike Playhouse", type: "theatre", city: "ZZtown" } })).id, (await db.venue.create({ data: { name: "The ZZ Lookalike", type: "theatre", city: "ZZtown" } })).id);
    made.sups.push((await db.supplier.create({ data: { name: "ZZ Lookalike Hire Ltd" } })).id, (await db.supplier.create({ data: { name: "ZZ Lookalike Hire" } })).id);
    let j = await (await m("/api/look-alikes?kind=venues")).json();
    const has = (j, ids) => (j.pairs ?? []).some(p => ids.includes(p.a.id) && ids.includes(p.b.id));
    ok(has(j, made.venues), "staff see the look-alike venues");
    ok(has(await (await m("/api/look-alikes?kind=suppliers")).json(), made.sups), "…and suppliers");
    ok((await m("/api/look-alikes?kind=contacts")).status === 200 && (await m("/api/look-alikes?kind=nope")).status === 400, "contacts list works; nonsense is turned back");
    if (crew) ok((await (await login(crew.email))("/api/look-alikes?kind=venues")).status === 403, "crew and freelancers can't see it");
    ok((await a("/api/look-alikes", { method: "POST", body: JSON.stringify({ kind: "venues", aId: made.venues[1], bId: made.venues[0] }) })).ok, "Not the same saves");
    j = await (await a("/api/look-alikes?kind=venues")).json();
    ok(!has(j, made.venues), "…and the pair stops showing");
    const page = await a("/look-alikes");
    ok(page.status === 200 && (await page.text()).includes("Look-alikes"), "the Look-alikes page opens");
    ok((await a(`/venues?open=${made.venues[0]}`)).status === 200 && (await a(`/suppliers?open=${made.sups[0]}`)).status === 200, "venue and supplier links open");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    if (before) await db.setting.update({ where: { key: before.key }, data: { value: before.value } }).catch(() => {});
    else await db.setting.deleteMany({ where: { key: "lookAlikes.notSame.venues" } }).catch(() => {});
    await db.venue.deleteMany({ where: { id: { in: made.venues } } }).catch(() => {});
    await db.supplier.deleteMany({ where: { id: { in: made.sups } } }).catch(() => {});
  }
});
