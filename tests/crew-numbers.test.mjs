import { run } from "./lib.mjs";
import { nextHireNumber, hireNumberPrefix } from "../lib/rentals.ts";

// CR- job numbers (8 Dec 2026, Toby): a crew-only quote is CR-YY-NNN (kit hires stay R-); a booking
// linked to it shows that number; a booking with no show, hire or build gets its own CR- number, from
// the same run. Numbers already issued keep them. Own test data (year 2098), removed at the end.
export default () => run("crew-numbers", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  ok(nextHireNumber(2098, [], "crew").startsWith("CR-98-") && nextHireNumber(2098, []).startsWith("R-98-") && hireNumberPrefix(2098, "crew") === "CR-98-", "a crew quote is CR-, a kit hire R-");
  ok(nextHireNumber(2098, ["CR-98-950", "R-98-990"], "crew") === "CR-98-951", "the CR- run carries on from the highest CR- number");

  const [, , member, admin] = users;
  const m = await login(member.email), a = await login(admin.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let entity = null;
  const planIds = [];
  try {
    entity = await db.entity.create({ data: { name: "CR numbers co", slug: "rentals-crnumbers", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/rentals-crnumbers/rentals";
    let r = await send(m, `${S}/hires`, "POST", { title: "ZZ CR crew", kind: "crew", outDate: "2098-06-27", returnDate: "2098-06-28", charges: [
      { crewRole: "Stage crew", crewPeople: 2, crewDays: 1, crewDate: "2098-06-27", unitPrice: 300, unitCost: 250 },
    ] });
    const crewQuote = await json(r);
    ok(r.status === 201 && /^CR-98-\d{3}$/.test(crewQuote.number), "a new crew quote gets a CR- number");
    r = await send(m, `${S}/hires`, "POST", { title: "ZZ CR kit", outDate: "2098-06-27", returnDate: "2098-06-28" });
    const kit = await json(r);
    ok(r.status === 201 && /^R-98-\d{3}$/.test(kit.number), "a kit hire keeps R-");

    // A booking linked to the crew quote shows its number
    r = await send(m, `/api/rentals/hires/${crewQuote.id}`, "PATCH", { status: "confirmed" });
    const linked = { id: (await json(r)).bookingId };
    if (linked.id) planIds.push(linked.id);
    let d = await json(await a(`/api/crew/plans/${linked.id}`));
    ok(!!linked.id && d.plan?.number === crewQuote.number && (await db.crewPlan.findUnique({ where: { id: linked.id } })).number === null, "a booking from the crew quote shows the quote's CR- number");

    // A booking with no show, hire or build gets its own, next in the same run
    r = await send(a, "/api/crew/plans", "POST", { name: "ZZ CR own", start: "2098-07-01" });
    const own = await json(r);
    if (own.id) planIds.push(own.id);
    d = await json(await a(`/api/crew/plans/${own.id}`));
    const n = Number(crewQuote.number.slice(6));
    ok(r.status === 201 && d.plan?.number === `CR-98-${String(n + 1).padStart(3, "0")}`, "an unlinked booking gets its own CR- number, after the quote's");
    r = await send(m, `${S}/hires`, "POST", { title: "ZZ CR crew 2", kind: "crew", outDate: "2098-08-01", returnDate: "2098-08-01" });
    ok((await json(r)).number === `CR-98-${String(n + 2).padStart(3, "0")}`, "the next crew quote carries on after the booking's number");

    // Linking it later shows the linked number; the booking keeps its own
    r = await send(a, `/api/crew/plans/${own.id}`, "PUT", { hireId: kit.id });
    d = await json(r);
    ok(r.status === 200 && d.plan?.number === kit.number && (await db.crewPlan.findUnique({ where: { id: own.id } })).number?.startsWith("CR-98-"), "linked to a hire, it shows the hire's number");
    r = await send(a, `/api/crew/plans/${linked.id}`, "PUT", { hireId: null });
    d = await json(r);
    ok(r.status === 200 && /^CR-98-\d{3}$/.test(d.plan?.number ?? "") && d.plan.number !== crewQuote.number, "a booking unlinked from its quote gets its own CR- number");
  } finally {
    await db.crewPlan.deleteMany({ where: { id: { in: planIds } } });
    if (entity) { await db.rentalHire.deleteMany({ where: { entityId: entity.id } }); await db.entity.delete({ where: { id: entity.id } }).catch(() => {}); }
  }
});
