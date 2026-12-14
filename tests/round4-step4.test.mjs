import { run } from "./lib.mjs";

// Round 4 audit, step 4 (5 Dec 2026): robots.txt, the Venues list loading less, the short show list
// for pick lists, and a report move saying how many will go before it moves them.
export default () => run("round4-step4", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const r0 = await anon("/robots.txt");
  const txt = await r0.text();
  ok(r0.status === 200 && /User-Agent: \*/i.test(txt) && /Disallow: \//.test(txt), "robots.txt is public and asks search engines to stay out");

  const [, , , admin] = users;
  const a = await login(admin.email);
  const made = [];
  try {
    const v = await db.venue.create({ data: { name: "Zz Round4 Venue", type: "theatre", city: "Testville", techNotes: "A long spec ".repeat(200), techSpecs: JSON.stringify({ stage: { width: "12m" } }), notes: "Stage door on the left", contacts: { create: [{ name: "Dana Lee", email: "dana@example.test" }] } } });
    made.push(v.id);
    const list = await (await a("/api/venues?list=1")).json();
    const row = list.find(x => x.id === v.id);
    ok(row && row.partial === true && row.techNotes === null && row.techSpecs === null && row.contacts.length === 0 && row._count.contacts === 1, "the Venues list carries names and places only, with the contact count");
    const full = await (await a("/api/venues")).json();
    ok(full.find(x => x.id === v.id)?.contacts?.length === 1, "the full list is still there for anything that needs it");
    const one = await (await a(`/api/venues/${v.id}`)).json();
    ok(one.techNotes?.startsWith("A long spec") && one.notes === "Stage door on the left" && one.contacts[0].name === "Dana Lee" && !one.partial, "opening a venue loads its spec, notes and contacts");
    ok((await a("/api/venues/abc")).status === 404 && (await anon(`/api/venues/${v.id}`)).status !== 200, "a bad venue link is not found, and signed-out people get nothing");

    const slim = await (await a("/api/productions?slim=1")).json();
    ok(Array.isArray(slim) && slim.every(p => Object.keys(p).sort().join() === "id,isTour,name,venue,venueRef"), "the short show list has names, venues and whether it tours only");

    // Moving a report: the page asks first, with how many will move
    const p1 = await db.production.create({ data: { name: "Zz Round4 Show", type: "Other" } });
    const p2 = await db.production.create({ data: { name: "Zz Round4 Show", type: "Other" } });
    const mk = (n) => db.showReport.create({ data: { productionId: p1.id, reportDate: new Date("2026-12-05T00:00:00Z"), performanceNumber: n, performance: n === 1 ? "Matinee" : "Evening", emailSubject: "Show report Sat", emailFrom: "sm@example.test" } });
    const [s1] = [await mk(1), await mk(2)];
    try {
      let r = await a(`/api/show-reports/${s1.id}/move`, { method: "POST", body: JSON.stringify({ productionId: p2.id, preview: true }) });
      const j = await r.json();
      ok(r.ok && j.count === 2 && (await db.showReport.count({ where: { productionId: p1.id } })) === 2, "a move preview says two reports from that email would go, and moves nothing");
      r = await a(`/api/show-reports/${s1.id}/move`, { method: "POST", body: JSON.stringify({ productionId: p2.id }) });
      ok(r.ok && (await db.showReport.count({ where: { productionId: p2.id } })) === 2, "then the move takes both");
    } finally {
      await db.showReport.deleteMany({ where: { productionId: { in: [p1.id, p2.id] } } });
      await db.production.deleteMany({ where: { id: { in: [p1.id, p2.id] } } });
    }
  } finally {
    await db.venueContact.deleteMany({ where: { venueId: { in: made } } });
    await db.venue.deleteMany({ where: { id: { in: made } } });
  }
});
