import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// PSG Hub phone app, stage 7d (10 Dec 2026): kit quotes from the phone. The phone uses the rentals space's
// own routes to list, make, change and copy a quote, and /api/staff-app/hire-quotes/[id]/send to check and
// send it. The send itself (a real email) isn't run here: only the check, which also makes the PDF, and the
// refusals. Own test data (example.test, a ZZ rentals space), removed at the end.
export default () => run("app-kit-quotes", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const day = n => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() + n * 86_400_000); };
  const iso = n => day(n).toISOString().slice(0, 10);

  const tag = crypto.randomBytes(3).toString("hex").toUpperCase();
  const emails = ["adm", "fre"].map(x => `app-kq-${x}-${tag.toLowerCase()}@example.test`);
  const made = { users: [], entity: null };
  try {
    const user = (email, name, role) => db.user.create({ data: { email, name, role, passwordHash: "x", permissions: JSON.stringify({ modules: [], allProductions: false }) } });
    const adm = await user(emails[0], `ZZ KQ Adm ${tag}`, "admin"), fre = await user(emails[1], `ZZ KQ Fre ${tag}`, "freelancer");
    made.users.push(adm.id, fre.id);
    // Its own made-up address for the sign-in limit (30 per 15 minutes per address): the whole suite runs from one
    const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`; // in CI, and app-api alone uses half
    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const a = await phone(emails[0], "571321"), f = await phone(emails[1], "571322");

    const rentals = await db.entity.create({ data: { name: `ZZ Rentals ${tag}`, slug: `zz-kq-${tag.toLowerCase()}`, hasSpace: true, spaceKind: "rentals" } });
    made.entity = rentals.id;
    const light = await db.rentalProduct.create({ data: { entityId: rentals.id, name: `ZZ Profile ${tag}`, category: "Lighting", weekRate: 30, dayRate: 10 } });
    const clamp = await db.rentalProduct.create({ data: { entityId: rentals.id, name: `ZZ Clamp ${tag}`, category: "Lighting", weekRate: 1, dayRate: 0.5 } });
    await db.rentalAccessory.create({ data: { productId: light.id, accessoryId: clamp.id, quantity: 2 } });
    for (const k of [1, 2, 3]) await db.rentalUnit.create({ data: { productId: light.id, barcode: `ZZKQ${tag}L${k}` } });
    for (const k of [1, 2, 3, 4, 5, 6]) await db.rentalUnit.create({ data: { productId: clamp.id, barcode: `ZZKQ${tag}C${k}` } });

    // The list, the kit and the clients the phone picks from
    let r = await a(`/api/spaces/${rentals.slug}/rentals`);
    let g = await json(r);
    const pl = g.products?.find(p => p.id === light.id);
    ok(r.status === 200 && pl?.accessories?.[0]?.productId === clamp.id && pl.accessories[0].quantity === 2 && pl.units?.available === 3 && Array.isArray(g.clients) && Array.isArray(g.hires), "the phone gets the space's kit (with accessories and what's in service), clients and hires");

    // A new quote, as the phone makes it
    r = await a(`/api/spaces/${rentals.slug}/rentals/hires`, { title: `ZZ Panto ${tag}`, kind: "hire", outDate: iso(10), returnDate: iso(16), vatRate: 20, validUntil: iso(14), clientName: `ZZ Client ${tag}`, clientEmail: `client-${tag.toLowerCase()}@example.test` });
    const q = await json(r);
    ok(r.status === 201 && q.status === "quote" && q.number && q.vatRate === 20 && q.lines?.length === 0, "a new quote is made as a quote, with no kit yet");

    // Kit added: the product and its accessories (free, under it), sent back with everything the line had
    const line = (p, quantity, accessoryOf = null) => ({ productId: p.id, quantity, note: null, dayRate: p.dayRate, weekRate: p.weekRate, unitPrice: null, discountPct: null, rateBasis: null, accessoryOf });
    r = await a(`/api/rentals/hires/${q.id}`, { lines: [line(light, 2), line(clamp, 4, light.id)], discountPct: 10, notes: "ZZ from the phone", outDate: iso(10), returnDate: iso(16) }, "PATCH");
    g = await json(r);
    ok(r.status === 200 && g.lines?.length === 2 && g.lines[1].accessoryOf === light.id && g.discountPct === 10 && g.notes === "ZZ from the phone", "kit, its accessory, the discount and notes are saved");
    ok(g.totals?.kit === 60 && g.totals.priced?.[1]?.amount === 0 && g.totals.hireDiscount === 6 && g.totals.net === 54 && g.totals.gross === 64.8, "the Hub works out the totals: a week's kit, the accessory free, 10% off, VAT");
    ok(Array.isArray(g.shortages) && g.shortages.length === 0, "nothing is short");

    // What's free over its dates, not counting this quote; and asking for more than there is
    g = await json(await a(`/api/spaces/${rentals.slug}/rentals/availability?from=${iso(10)}&to=${iso(16)}&exclude=${q.id}`));
    ok(g.products?.find(p => p.id === light.id)?.free === 3, "the free count leaves out the quote being changed");
    r = await a(`/api/rentals/hires/${q.id}`, { lines: [line(light, 5), line(clamp, 10, light.id)] }, "PATCH");
    g = await json(r);
    ok(r.status === 200 && g.status === "quote" && g.shortages?.some(s => s.productId === light.id && s.short === 2), "a quote can ask for more than there is, and says what's short");
    await a(`/api/rentals/hires/${q.id}`, { lines: [line(light, 2), line(clamp, 4, light.id)] }, "PATCH");

    // Copied to new dates
    r = await a(`/api/rentals/hires/${q.id}/duplicate`, { outDate: iso(40) });
    const copy = await json(r);
    ok(r.status === 201 && copy.id !== q.id && copy.status === "quote" && copy.outDate.slice(0, 10) === iso(40) && copy.returnDate.slice(0, 10) === iso(46) && copy.lines?.length === 2 && copy.clientEmail === q.clientEmail, "copied to a new quote on new dates, with its kit and client");

    // Sending: the check first (it makes the PDF too)
    r = await a(`/api/staff-app/hire-quotes/${q.id}/send`, { check: true });
    g = await json(r);
    ok(r.status === 200 && g.to === q.clientEmail && g.net === 54 && g.gross === 64.8 && g.lines === 2 && g.lastSent === null && typeof g.mailOn === "boolean", "the check says who it goes to, the totals and that it hasn't been sent");
    ok(g.pdf?.kb > 1 && g.pdf.name.startsWith(q.number) && g.subject === `Hire quote ${q.number}: ZZ Panto ${tag}`, "…and the quote's PDF is made on the server");
    ok((await a(`/api/staff-app/hire-quotes/${q.id}/send`, { to: "not an email" })).status === 400, "a bad email address is refused");
    const empty = await json(await a(`/api/spaces/${rentals.slug}/rentals/hires`, { title: `ZZ Empty ${tag}`, kind: "hire", outDate: iso(10), returnDate: iso(12), clientName: "ZZ" }));
    ok((await a(`/api/staff-app/hire-quotes/${empty.id}/send`, { to: `x-${tag.toLowerCase()}@example.test` })).status === 400, "a quote with nothing on it isn't sent");
    await db.rentalHire.update({ where: { id: copy.id }, data: { status: "confirmed" } });
    ok((await a(`/api/staff-app/hire-quotes/${copy.id}/send`, { check: true })).status === 400, "a confirmed hire isn't sent as a quote");
    ok((await a(`/api/staff-app/hire-quotes/999999999/send`, { check: true })).status === 404, "no such quote");
    ok(![200, 201].includes((await f(`/api/staff-app/hire-quotes/${q.id}/send`, { check: true })).status), "a freelancer can't check or send a quote");
    ok(![200, 201].includes((await f(`/api/spaces/${rentals.slug}/rentals`)).status), "…nor see the rentals space");
    ok((await fetch(`${BASE}/api/staff-app/hire-quotes/${q.id}/send`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ check: true }) })).status !== 200, "without signing in, nothing");
    ok(await db.rentalQuoteVersion.count({ where: { hireId: q.id } }) === 0, "checking keeps no version and sends nothing");
  } finally {
    if (made.entity) {
      for (const m of ["rentalQuoteVersion", "rentalHireLine", "rentalHireCharge", "rentalHireSection"]) await db[m].deleteMany({ where: { hire: { entityId: made.entity } } }).catch(() => {});
      await db.rentalHire.deleteMany({ where: { entityId: made.entity } }).catch(() => {});
      await db.rentalUnit.deleteMany({ where: { product: { entityId: made.entity } } }).catch(() => {});
      await db.rentalProduct.deleteMany({ where: { entityId: made.entity } }).catch(() => {});
      await db.entity.delete({ where: { id: made.entity } }).catch(() => {});
    }
    await db.appDevice.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email: { in: emails } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
