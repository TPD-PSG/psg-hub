import { run } from "./lib.mjs";

// New Production (2 Dec 2026): the same settings as Edit can be set when a production is made.
export default () => run("new-production", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const made = { prods: [], venue: null, bd: null };
  try {
    made.venue = await db.venue.create({ data: { name: "New production test venue", type: "theatre" } });
    made.bd = await db.client.create({ data: { name: "New production test client", type: "promoter" } });
    const a = await login(admin.email), m = await login(member.email), c = await login(client.email);
    const create = async (who, body) => { const r = await who("/api/productions", { method: "POST", body: JSON.stringify(body) }); const d = await r.json().catch(() => ({})); if (d.id) made.prods.push(d.id); return { r, d }; };
    let { r, d } = await create(a, {
      name: "NP test show", type: "Musical", status: "planning", announcementStatus: "nda", internalStatus: "confirmed",
      productionManager: "Toby", venueId: String(made.venue.id), venue: "", bdClientId: String(made.bd.id), isTour: true,
      startDate: "2027-01-10", endDate: "2027-02-20", color: "#10b981", reportEmail: "reports@example.test", sharepointUrl: "https://example.test/folder", notes: "Up front",
    });
    const p = d.id && await db.production.findUnique({ where: { id: d.id } });
    ok(r.status === 201 && p.internalStatus === "confirmed" && p.productionManager === "Toby" && p.venueId === made.venue.id && p.bdClientId === made.bd.id && p.isTour === true, "the edit settings can be set when it's made");
    ok(p.color === "#10b981" && p.reportEmail === "reports@example.test" && p.sharepointUrl === "https://example.test/folder" && p.announcementStatus === "nda" && p.notes === "Up front", "…colour, report email, SharePoint folder and the rest too");
    // Show Report Email left the Edit form (10 Dec 2026): saving the form without it keeps the stored address
    const put = await a(`/api/productions/${p.id}`, { method: "PUT", body: JSON.stringify({ name: "NP test show", type: "Musical", status: "planning", notes: "Edited" }) });
    const after = await db.production.findUnique({ where: { id: p.id } });
    ok(put.ok && after.notes === "Edited" && after.reportEmail === "reports@example.test", "saving the Edit form without a report email keeps the stored one");
    ({ r, d } = await create(a, { name: "NP test plain" }));
    const plain = d.id && await db.production.findUnique({ where: { id: d.id } });
    ok(r.status === 201 && plain.internalStatus === "pencil" && !plain.isTour && plain.color === null && plain.venueId === null, "only a name is needed: pencilled, not touring, no colour");
    const psg = await db.entity.findFirst({ where: { archived: false, OR: [{ name: "Production Solutions Group" }, { shortName: "PSG" }] } });
    ok(plain.entityId === (psg ? psg.id : null), "a new production with no company picked goes under Production Solutions Group");
    ok((await create(a, { name: "NP bad venue", venueId: 99999999 })).r.status === 400 && (await create(a, { name: "NP bad client", bdClientId: 99999999 })).r.status === 400, "a venue or client that isn't there is refused");
    ({ d } = await create(a, { name: "NP odd values", color: "red; x", sharepointUrl: "javascript:alert(1)", internalStatus: "maybe" }));
    const odd = d.id && await db.production.findUnique({ where: { id: d.id } });
    ok(odd && odd.color === null && odd.sharepointUrl === null && odd.internalStatus === "pencil", "odd colours, links and statuses aren't saved");
    ({ r, d } = await create(m, { name: "NP member show" }));
    ok(r.status === 201 && !!(await db.productionTeam.findFirst({ where: { productionId: d.id, userId: member.id } })), "staff who only see their own productions are put on the team of one they make");
    ok((await m(`/api/productions/${d.id}`)).ok, "…so they can open it");
    ok(!(await db.productionTeam.findFirst({ where: { productionId: made.prods[0], userId: admin.id } })), "admins aren't added to the team");
    ok((await create(c, { name: "NP client try" })).r.status === 403, "clients can't make productions");
    // the Production Manager picker lists active staff only
    const staff = await (await m("/api/users?staff=1")).json();
    const ids = Array.isArray(staff) ? staff.map(s => s.id) : [];
    ok(ids.includes(member.id) && ids.includes(admin.id) && !ids.includes(client.id), "the Production Manager list is staff, not clients");
    ok(Array.isArray(staff) && staff.every(s => Object.keys(s).sort().join() === "id,name"), "…and only their names");
    ok((await c("/api/users?staff=1")).status === 403, "clients can't get the staff list");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.prods.length) await db.production.deleteMany({ where: { id: { in: made.prods } } }).catch(() => {});
    if (made.venue) await db.venue.delete({ where: { id: made.venue.id } }).catch(() => {});
    if (made.bd) await db.client.delete({ where: { id: made.bd.id } }).catch(() => {});
  }
});
