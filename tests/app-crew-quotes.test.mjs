import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// PSG Hub phone app, stage 7e (10 Dec 2026): crew quotes from the phone, day by day like Flex. The phone
// makes a crew-only job (kind "crew") and sends its crew lines as the website does: one line per role per
// day, with the day, start and finish, by the day (days charged ½/1/1½) or every hour, and travel by the
// mile. The crew rate card is read only (it's shared, so nothing is added to it). The send itself isn't
// run, only its check. Own test data (example.test, a ZZ rentals space), removed at the end.
export default () => run("app-crew-quotes", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const iso = n => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() + n * 86_400_000).toISOString().slice(0, 10); };

  const tag = crypto.randomBytes(3).toString("hex").toUpperCase();
  const emails = ["adm", "fre"].map(x => `app-cq-${x}-${tag.toLowerCase()}@example.test`);
  const made = { users: [], entity: null };
  try {
    const user = (email, name, role) => db.user.create({ data: { email, name, role, passwordHash: "x", permissions: JSON.stringify({ modules: [], allProductions: false }) } });
    const adm = await user(emails[0], `ZZ CQ Adm ${tag}`, "admin"), fre = await user(emails[1], `ZZ CQ Fre ${tag}`, "freelancer");
    made.users.push(adm.id, fre.id);
    // Its own made-up address for the sign-in limit (30 per 15 minutes per address): the whole suite runs from one in CI
    const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const a = await phone(emails[0], "571331"), f = await phone(emails[1], "571332");

    const rentals = await db.entity.create({ data: { name: `ZZ Rentals ${tag}`, slug: `zz-cq-${tag.toLowerCase()}`, hasSpace: true, spaceKind: "rentals" } });
    made.entity = rentals.id;

    // The crew rate card the phone picks roles from
    let r = await a(`/api/spaces/${rentals.slug}/rentals/crew-rates`);
    let g = await json(r);
    ok(r.status === 200 && Array.isArray(g.rates) && g.rates.every(x => typeof x.role === "string" && typeof x.unit === "string"), "the phone gets the crew rate card");

    // A new crew quote, as the phone makes it: its first day and the venue
    r = await a(`/api/spaces/${rentals.slug}/rentals/hires`, { title: `ZZ Gala ${tag}`, kind: "crew", outDate: iso(10), returnDate: iso(10), vatRate: 20, validUntil: iso(3), clientName: `ZZ Client ${tag}`, clientEmail: `client-${tag.toLowerCase()}@example.test`, deliveryTo: "ZZ Theatre\n1 Stage Street" });
    const q = await json(r);
    ok(r.status === 201 && q.kind === "crew" && q.status === "quote" && q.deliveryTo === "ZZ Theatre\n1 Stage Street", "a crew quote is made with its venue");

    // Day by day: day 1 two roles (by the day, and every hour), day 2 a half day; travel by the mile
    const stage = `ZZ Stage crew ${tag}`, tech = `ZZ Tech ${tag}`;
    const crew = (role, people, date, start, end, unit, price, units, activity) => ({ crewRole: role, crewPeople: people, crewDays: 1, crewDate: date, crewStart: start, crewEnd: end, crewUnit: unit, crewDayUnits: unit ? null : units, crewActivity: activity, unitPrice: price, unitCost: null });
    const charges = [
      crew(stage, 2, iso(10), "08:00", "17:00", null, 200, 1, "Load in"),
      crew(tech, 1, iso(10), "08:00", "20:00", "hour", 300, null, "Load in"), // £25 an hour × 12 hours
      crew(stage, 2, iso(11), "08:00", "12:00", null, 200, 0.5, "Load out"),
      { description: "Travel: Van, there and back", quantity: 100, unitPrice: 0.55, unitCost: 0.55 },
    ];
    r = await a(`/api/rentals/hires/${q.id}`, { outDate: iso(10), returnDate: iso(11), deliveryTo: "ZZ Theatre\n1 Stage Street", discountPct: null, notes: "ZZ phone", charges }, "PATCH");
    g = await json(r);
    const byRole = (role, date) => g.charges?.find(c => c.crewRole === role && c.crewDate?.slice(0, 10) === date);
    ok(r.status === 200 && g.charges?.length === 4 && g.returnDate.slice(0, 10) === iso(11), "the crew days and travel are saved, and the job runs to its last day");
    ok(byRole(stage, iso(10))?.quantity === 2 && byRole(stage, iso(11))?.quantity === 1 && byRole(stage, iso(11))?.crewDayUnits === 0.5, "by the day: people × days charged (a half day on day 2)");
    const h = byRole(tech, iso(10));
    ok(h?.crewUnit === "hour" && h.crewStart === "08:00" && h.crewEnd === "20:00" && h.quantity === 1 && h.unitPrice === 300 && h.description.includes("12 hours"), "every hour: the day's price is the rate × its hours");
    ok(g.totals?.charges === 955 && g.totals.net === 955 && g.totals.gross === 1146, "the Hub works out the totals: crew 900, travel 55, VAT");
    ok(byRole(stage, iso(10))?.crewActivity === "Load in" && byRole(stage, iso(11))?.crewActivity === "Load out", "what they're doing each day is kept");

    // Mistakes the phone might send
    r = await a(`/api/rentals/hires/${q.id}`, { charges: [crew(tech, 1, iso(10), null, null, "hour", 25, null, null)] }, "PATCH");
    ok(r.status === 400, "every hour without a start and finish is refused");
    r = await a(`/api/rentals/hires/${q.id}`, { charges: [crew(stage, 0, iso(10), null, null, null, 200, 1, null)] }, "PATCH");
    ok(r.status === 400, "no people is refused");
    g = await json(await a(`/api/rentals/hires/${q.id}`));
    ok(g.charges?.length === 4, "…and a refused save changes nothing");

    // Staffing: is the crew directory able to cover each role on each day
    r = await a(`/api/spaces/${rentals.slug}/rentals/crew-capacity`, { lines: [{ role: tech, date: iso(10), days: 1, people: 1 }], hireId: q.id });
    g = await json(r);
    const row = g.rows?.find(x => x.role === tech && x.date === iso(10));
    ok(r.status === 200 && row && row.inDirectory === 0 && row.needed === 1, "the staffing box says no one in the directory does a role nobody has");

    // In the space's list as a crew quote (the phone shows these under Crew quotes)
    g = await json(await a(`/api/spaces/${rentals.slug}/rentals`));
    ok(g.hires?.some(x => x.id === q.id && x.kind === "crew"), "it's listed as a crew quote");

    // Copied to a new first day: every day moves with it
    r = await a(`/api/rentals/hires/${q.id}/duplicate`, { outDate: iso(40) });
    const copy = await json(r);
    const moved = (copy.charges ?? []).filter(c => c.crewRole).map(c => c.crewDate?.slice(0, 10)).sort();
    ok(r.status === 201 && copy.kind === "crew" && copy.outDate.slice(0, 10) === iso(40) && JSON.stringify(moved) === JSON.stringify([iso(40), iso(40), iso(41)]), "copied to a new first day, its crew days move with it");

    // Sending: the check (and its PDF)
    r = await a(`/api/staff-app/hire-quotes/${q.id}/send`, { check: true });
    g = await json(r);
    ok(r.status === 200 && g.subject === `Crew quote ${q.number}: ZZ Gala ${tag}` && g.net === 955 && g.charges === 4 && g.pdf?.kb > 1, "the send check names it a crew quote, with its totals and PDF");

    // Who can
    ok(![200, 201].includes((await f(`/api/rentals/hires/${q.id}`, { notes: "no" }, "PATCH")).status), "a freelancer can't change a crew quote");
    ok(![200, 201].includes((await f(`/api/spaces/${rentals.slug}/rentals/crew-rates`)).status), "…nor see the rate card");
    ok(await db.rentalQuoteVersion.count({ where: { hireId: q.id } }) === 0, "nothing was sent");
  } finally {
    if (made.entity) {
      for (const m of ["rentalQuoteVersion", "rentalHireLine", "rentalHireCharge", "rentalHireSection"]) await db[m].deleteMany({ where: { hire: { entityId: made.entity } } }).catch(() => {});
      await db.rentalHire.deleteMany({ where: { entityId: made.entity } }).catch(() => {});
      await db.entity.delete({ where: { id: made.entity } }).catch(() => {});
    }
    await db.appDevice.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email: { in: emails } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
