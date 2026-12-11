import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// PSG Hub phone app, stage 7o (11 Dec 2026): a hire's costs and sub-hires from the phone, through the same
// routes as the website. Add a sub-hire and move it on, add travel and stay (a hotel from rooms × nights,
// mileage at 55p), mark one booked, remove them; a freelancer can't. Own test data (example.test, ZZ
// names), removed at the end. Nothing is flagged to Finance and nobody is emailed.
export default () => run("app-hire-costs", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const iso = n => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() + n * 86_400_000).toISOString().slice(0, 10); };

  const tag = crypto.randomBytes(3).toString("hex").toUpperCase();
  const emails = ["adm", "fre"].map(x => `app-hc-${x}-${tag.toLowerCase()}@example.test`);
  const made = { users: [], entity: null };
  try {
    const user = (email, name, role) => db.user.create({ data: { email, name, role, passwordHash: "x", permissions: JSON.stringify({ modules: [], allProductions: false }) } });
    const adm = await user(emails[0], `ZZ HC Adm ${tag}`, "admin"), fre = await user(emails[1], `ZZ HC Fre ${tag}`, "freelancer");
    made.users.push(adm.id, fre.id);
    const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const a = await phone(emails[0], "571371"), f = await phone(emails[1], "571372");

    const rentals = await db.entity.create({ data: { name: `ZZ Rentals ${tag}`, slug: `zz-hc-${tag.toLowerCase()}`, hasSpace: true, spaceKind: "rentals" } });
    made.entity = rentals.id;
    const q = await json(await a(`/api/spaces/${rentals.slug}/rentals/hires`, { title: `ZZ Gig ${tag}`, outDate: iso(20), returnDate: iso(23), vatRate: 20, clientName: `ZZ Client ${tag}` }));
    ok(Number.isInteger(q.id), "a quote to cost");

    // Sub-hires: add, move on, remove
    let r = await a(`/api/rentals/hires/${q.id}/subhires`, { description: "", quantity: 1 });
    ok(r.status === 400, "a sub-hire needs to say what it is");
    r = await a(`/api/rentals/hires/${q.id}/subhires`, { description: `ZZ Truss ${tag}`, quantity: 4, supplierName: "ZZ Hire Co", cost: 120 });
    const sub = await json(r);
    ok(r.status === 201 && sub.quantity === 4 && sub.cost === 120 && sub.status === "needed", "a sub-hire is added as needed, with its supplier and cost");
    r = await a(`/api/rentals/subhires/${sub.id}`, { status: "ordered" }, "PATCH");
    ok(r.status === 200 && (await json(r)).status === "ordered", "…and marked ordered");
    let h = await json(await a(`/api/rentals/hires/${q.id}`));
    ok(h.subHires?.length === 1 && h.subHires[0].status === "ordered" && Array.isArray(h.shortages), "the hire the phone reads has its sub-hires and what it's short of");

    // Travel and stay
    const costs = `/api/rentals/hires/${q.id}/costs`;
    r = await a(costs, { kind: "hotel", what: "ZZ Inn", date: iso(20), unitCost: 80 });
    ok(r.status === 400 && /check-in and check-out/.test((await json(r)).error ?? ""), "a hotel needs its check-out");
    r = await a(costs, { kind: "hotel", what: "ZZ Inn", who: "ZZ Driver", date: iso(20), endDate: iso(23), rooms: 2, unitCost: 80, unitPrice: 95, status: "needed" });
    let g = await json(r);
    const hotel = g.costs?.find(x => x.kind === "hotel");
    ok(r.status === 201 && hotel?.quantity === 6 && g.total === 480 && g.toBook === 1, "a hotel is 2 rooms × 3 nights at £80, to book");
    r = await a(costs, { kind: "mileage", what: "Van to the venue", quantity: 100 });
    g = await json(r);
    ok(r.status === 201 && g.costs?.find(x => x.kind === "mileage")?.unitCost === 0.55 && g.total === 535, "mileage is 55p a mile unless given");
    h = await json(await a(`/api/rentals/hires/${q.id}`));
    ok(h.charges?.some(c => c.unitPrice === 95), "a cost with a client price is charged on the hire");
    r = await a(`/api/rentals/costs/${hotel.id}`, { status: "booked" }, "PATCH");
    g = await json(r);
    ok(r.status === 200 && g.costs.find(x => x.id === hotel.id)?.status === "booked" && g.costs.find(x => x.id === hotel.id)?.quantity === 6 && g.toBook === 1, "marking it booked keeps its rooms and nights");

    // Who can
    ok(![200, 201].includes((await f(costs)).status), "a freelancer can't see a hire's costs");
    ok(![200, 201].includes((await f(costs, { kind: "expense", what: "x", unitCost: 1 })).status), "…nor add one");
    ok(![200, 201].includes((await f(`/api/rentals/subhires/${sub.id}`, { status: "received" }, "PATCH")).status), "…nor move a sub-hire on");

    // Removing
    r = await a(`/api/rentals/costs/${hotel.id}`, undefined, "DELETE");
    g = await json(r);
    ok(r.status === 200 && g.costs.length === 1 && g.total === 55, "removing the hotel takes it off");
    h = await json(await a(`/api/rentals/hires/${q.id}`));
    ok(!h.charges?.some(c => c.unitPrice === 95), "…and its client charge");
    r = await a(`/api/rentals/subhires/${sub.id}`, undefined, "DELETE");
    ok(r.status === 200 && (await db.rentalSubHire.count({ where: { hireId: q.id } })) === 0, "a sub-hire is removed");
    ok(await db.financeFlag.count({ where: { hireId: q.id } }) === 0, "nothing was flagged to Finance");
  } finally {
    if (made.entity) {
      const hires = (await db.rentalHire.findMany({ where: { entityId: made.entity }, select: { id: true } }).catch(() => [])).map(x => x.id);
      if (hires.length) {
        await db.financeFlag.deleteMany({ where: { hireId: { in: hires } } }).catch(() => {});
        await db.rentalHireCost.deleteMany({ where: { hireId: { in: hires } } }).catch(() => {});
        await db.rentalSubHire.deleteMany({ where: { hireId: { in: hires } } }).catch(() => {});
      }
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
