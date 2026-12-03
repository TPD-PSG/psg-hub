import { run } from "./lib.mjs";

// Event quotes (3 Dec 2026): a hire split into sections the team names, each on the hire's dates
// or its own (inside the hire's), with kit held and charged for its own days, charges with what
// they cost us, and the total, cost, margin and weight of each section.
export default () => run("event-quotes", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member] = users;
  const m = await login(member.email), f = await login(free.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let entity = null;
  const crewIds = [], clientIds = [];
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    const L = await import("../lib/rentals.ts");
    const t = L.hireTotals({
      outDate: "2099-05-01", returnDate: "2099-05-05", discountPct: 10, vatRate: 20,
      sections: [{ id: 1, name: "Main" }, { id: 2, name: "Lobby", outDate: "2099-05-02", returnDate: "2099-05-03" }],
      lines: [{ quantity: 2, dayRate: 100, sectionId: 1, weightKg: 20 }, { quantity: 1, dayRate: 100, sectionId: 2, weightKg: 5 }],
      charges: [{ quantity: 2, unitPrice: 250, unitCost: 180, sectionId: 1 }, { quantity: 1, unitPrice: 50 }],
      subHires: [{ cost: 40, sectionId: 2 }],
    });
    // Main: 2 × £100 × 5 days = 1000, less 10% = 900, + crew 500 → 1400; cost 360. Lobby: £100 × 2 days = 200, less 20 → 180; cost 40.
    const [main, lobby, loose] = t.groups;
    ok(t.priced[0].days === 5 && t.priced[1].days === 2, "each line is charged for its section's days (the hire's, or the section's own)");
    ok(main.net === 1400 && main.cost === 360 && main.margin === 1040 && main.weightKg === 40, `a section's total, cost, margin and weight (Main £${main.net}, margin £${main.margin})`);
    ok(lobby.net === 180 && lobby.cost === 40 && lobby.marginPct === 77.8, "the hire's discount is shared across each section's kit; a sub-hire's cost counts in its section");
    ok(loose.sectionId === null && loose.net === 50 && t.net === 1630 && t.cost === 400 && t.margin === 1230, "anything in no section has its own group, and the hire's totals add them all up");
    ok(L.sectionDays({ outDate: "2099-05-01", returnDate: "2099-05-05" }, { id: 1, outDate: "2099-05-02", returnDate: "2099-05-04", chargeDays: 1 }) === 1, "a section's days charged can be set lower than its days away");

    // Kit on its own dates is held for those days only
    const owned = new Map([[7, 4]]);
    const other = [{ id: 99, status: "confirmed", outDate: "2099-05-04", returnDate: "2099-05-05", lines: [{ productId: 7, quantity: 4 }] }];
    ok(L.shortages({ outDate: "2099-05-01", returnDate: "2099-05-05", lines: [{ productId: 7, quantity: 4, outDate: "2099-05-01", returnDate: "2099-05-02" }] }, owned, other).length === 0,
      "a section away on days the other hire isn't doesn't clash with it");
    const s = L.shortages({ outDate: "2099-05-01", returnDate: "2099-05-05", lines: [{ productId: 7, quantity: 4 }] }, owned, other);
    ok(s.length === 1 && s[0].short === 4 && s[0].free === 0, "kit on the hire's dates does clash");
    const twoSecs = L.shortages({ outDate: "2099-05-01", returnDate: "2099-05-05", lines: [{ productId: 7, quantity: 3, outDate: "2099-05-01", returnDate: "2099-05-02" }, { productId: 7, quantity: 3, outDate: "2099-05-02", returnDate: "2099-05-03" }] }, owned, []);
    ok(twoSecs.length === 1 && twoSecs[0].wanted === 6 && twoSecs[0].short === 2, "two sections wanting the same kit on an overlapping day add up on that day");
    const av = L.availability(owned, [{ id: 1, status: "confirmed", outDate: "2099-05-01", returnDate: "2099-05-05", lines: [{ productId: 7, quantity: 2, outDate: "2099-05-03", returnDate: "2099-05-03" }] }], "2099-05-01", "2099-05-05");
    ok(av.get(7).byDay.map(d => d.free).join(",") === "4,4,2,4,4", "availability holds a section's kit on its own days");

    // ── On a hire ────────────────────────────────────────────────────────────
    entity = await db.entity.create({ data: { name: "Event quotes co", slug: "rentals-evq", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/rentals-evq/rentals";
    const spot = await json(await send(m, `${S}/products`, "POST", { name: "Spot", category: "Lighting", dayRate: 50, weightKg: 22, count: 4 }));
    const desk = await json(await send(m, `${S}/products`, "POST", { name: "Desk", category: "Sound", dayRate: 120, weightKg: 30, count: 1 }));
    const base = { title: "Awards dinner", outDate: "2099-06-01", returnDate: "2099-06-05" };
    const bad = async (body, label) => ok((await send(m, `${S}/hires`, "POST", { ...base, ...body })).status === 400, label);
    await bad({ sections: [{ name: "" }] }, "every section needs a name");
    await bad({ sections: [{ name: "Lobby", outDate: "2099-06-02" }] }, "a section has both its own dates or neither");
    await bad({ sections: [{ name: "Lobby", outDate: "2099-05-30", returnDate: "2099-06-02" }] }, "a section's dates sit inside the hire's");
    await bad({ sections: [{ name: "Lobby", outDate: "2099-06-03", returnDate: "2099-06-02" }] }, "a section's kit can't come back before it goes out");
    await bad({ sections: [{ name: "Main" }], lines: [{ productId: spot.id, quantity: 1, section: 3 }] }, "a line can only be in one of the hire's sections");
    await bad({ sections: [{ name: "Main" }], charges: [{ description: "Crew", quantity: 1, unitPrice: 10, unitCost: -5, section: 0 }] }, "a charge's cost is 0 or more");
    await bad({ pdfDetail: "pictures" }, "the PDF shows every line or one price per section");

    let r = await send(m, `${S}/hires`, "POST", {
      ...base, pdfDetail: "sections",
      sections: [{ name: "Main room" }, { name: "Drinks reception", outDate: "2099-06-02", returnDate: "2099-06-03" }],
      lines: [{ productId: spot.id, quantity: 2, section: 0 }, { productId: spot.id, quantity: 2, section: 1 }, { productId: desk.id, quantity: 1, section: 0 }],
      charges: [{ description: "Generator", quantity: 1, unitPrice: 400, unitCost: 250, section: 0 }, { description: "Florist liaison", quantity: 1, unitPrice: 60, section: 1 }],
    });
    let q = await json(r);
    const [mainSec, drinks] = q.sections ?? [];
    ok(r.status === 201 && q.sections.length === 2 && drinks.name === "Drinks reception" && drinks.outDate.startsWith("2099-06-02") && mainSec.outDate === null && q.pdfDetail === "sections", "an event quote saves its sections, in order, with their own dates where given");
    ok(q.lines.filter(l => l.sectionId === mainSec.id).length === 2 && q.lines.filter(l => l.sectionId === drinks.id).length === 1 && q.charges.find(c => c.description === "Generator")?.sectionId === mainSec.id && q.charges.find(c => c.description === "Generator")?.unitCost === 250,
      "its kit and charges are saved in their sections, with what the charges cost us");
    // Main: spots 2 × £50 × 5 = 500, desk £120 × 5 = 600, generator 400 → 1500, cost 250. Drinks: 2 × £50 × 2 days = 200 + 60 → 260.
    const gm = q.totals.groups.find(g => g.sectionId === mainSec.id), gd = q.totals.groups.find(g => g.sectionId === drinks.id);
    ok(gm.net === 1500 && gm.cost === 250 && gm.margin === 1250 && gm.weightKg === 74 && gd.net === 260 && q.totals.net === 1760, `the hire comes back with each section's total, cost, margin and weight (Main £${gm.net}, Drinks £${gd.net})`);
    ok(q.shortages.length === 0, "4 spots, 2 in each section, with only 4 owned, are not short: both sections share days but have 4 between them");
    let list = await json(await m(S));
    ok(list.hires.find(h => h.id === q.id)?.sections === 2 && list.hires.find(h => h.id === q.id)?.net === 1760, "the hire list shows it's an event and its value counts each section's days");

    // A confirmed hire on days outside the drinks reception doesn't clash with its kit
    const clash = await json(await send(m, `${S}/hires`, "POST", { title: "Other", outDate: "2099-06-04", returnDate: "2099-06-05", lines: [{ productId: spot.id, quantity: 3 }] }));
    r = await send(m, `/api/rentals/hires/${clash.id}`, "PATCH", { status: "confirmed" });
    ok(r.status === 200, "another hire takes 3 of the 4 spots on the 4th and 5th");
    r = await send(m, `/api/rentals/hires/${q.id}`, "PATCH", { status: "confirmed" });
    ok(r.status === 409, "the event's main room needs its 2 spots all week, so with 3 out on the 4th and 5th it's short");
    r = await send(m, `/api/rentals/hires/${q.id}`, "PATCH", { sections: [{ id: mainSec.id, name: "Main room", outDate: "2099-06-01", returnDate: "2099-06-03" }, { id: drinks.id, name: "Drinks reception", outDate: "2099-06-02", returnDate: "2099-06-03" }], status: "confirmed" });
    q = await json(r);
    ok(r.status === 200 && q.status === "confirmed" && q.sections[0].id === mainSec.id, "giving the main room its own dates (1st to 3rd) frees the clash, and sections keep their ids when saved again");
    const avail = await json(await m(`${S}/availability?from=2099-06-01&to=2099-06-05`));
    const spotDays = avail.products.find(p => p.id === spot.id);
    ok(spotDays && spotDays.free === 0 && spotDays.byDay.map(d => d.free).join(",") === "2,0,0,1,1", `Availability holds each section's kit on its own days (${spotDays?.byDay.map(d => d.free).join(",")})`);
    ok((await send(m, `/api/rentals/hires/${q.id}`, "PATCH", { returnDate: "2099-06-02" })).status === 400, "the hire's dates can't shrink past a section's own dates");

    // Crew jobs and sub-hires go in a section; a booked job's charge carries its pay as the cost
    const otherSec = await db.rentalHireSection.create({ data: { hireId: clash.id, name: "Elsewhere" } });
    ok((await send(m, "/api/crew-jobs", "POST", { hireId: q.id, role: "Stagehand", date: "2099-06-01", sectionId: otherSec.id })).status === 400, "a crew job can't go in another hire's section");
    const job = await json(await send(m, "/api/crew-jobs", "POST", { hireId: q.id, role: "Lighting tech", date: "2099-06-01", places: 2, payRate: 200, chargeRate: 300, sectionId: mainSec.id }));
    ok(job.sectionId === mainSec.id, "a crew job is put in a section");
    const crew = await db.crew.create({ data: { name: "Test Tech", discipline: "Lighting" } }); crewIds.push(crew.id);
    await db.crewOffer.create({ data: { jobId: job.id, crewId: crew.id, token: `evq-${Date.now()}`, status: "booked" } });
    await send(m, `/api/crew-jobs/${job.id}`, "PATCH", { notes: "Black clothes" }); // keeps the hire's crew charge in step
    let ch = await db.rentalHireCharge.findUnique({ where: { crewJobId: job.id } });
    ok(ch?.sectionId === mainSec.id && ch.unitCost === 200 && ch.unitPrice === 300 && ch.quantity === 1, "the booked crew's charge sits in the job's section, with their pay as what it costs us");
    await send(m, `/api/crew-jobs/${job.id}`, "PATCH", { sectionId: drinks.id });
    ch = await db.rentalHireCharge.findUnique({ where: { crewJobId: job.id } });
    ok(ch?.sectionId === drinks.id, "moving the job to another section moves its charge");
    ok((await send(m, `/api/rentals/hires/${q.id}/subhires`, "POST", { productId: spot.id, quantity: 1, cost: 35, sectionId: otherSec.id })).status === 400, "a sub-hire can't go in another hire's section");
    r = await send(m, `/api/rentals/hires/${q.id}/subhires`, "POST", { productId: desk.id, quantity: 1, cost: 35, sectionId: mainSec.id });
    ok(r.status === 201 && (await json(r)).sectionId === mainSec.id, "a sub-hire is put in a section");
    q = await json(await m(`/api/rentals/hires/${q.id}`));
    const gm2 = q.totals.groups.find(g => g.sectionId === mainSec.id), gd2 = q.totals.groups.find(g => g.sectionId === drinks.id);
    ok(gm2.cost === 285 && gd2.cost === 200 && gd2.net === 560, `costs land in their sections: generator + sub-hire in Main (£${gm2.cost}), the crew in Drinks (£${gd2.cost})`);

    // Removing a section: what was in it leaves no section behind; its crew job stays, in no section
    r = await send(m, `/api/rentals/hires/${q.id}`, "PATCH", {
      sections: [{ id: mainSec.id, name: "Main room", outDate: "2099-06-01", returnDate: "2099-06-03" }],
      lines: [{ productId: spot.id, quantity: 2, section: 0 }], charges: [{ description: "Generator", quantity: 1, unitPrice: 400, unitCost: 250, section: 0 }],
    });
    q = await json(r);
    ok(r.status === 200 && q.sections.length === 1 && !(await db.rentalHireSection.findUnique({ where: { id: drinks.id } })) && (await db.crewJob.findUnique({ where: { id: job.id } }))?.sectionId === null,
      "a section taken off goes; its crew job stays on the hire in no section");
    ok(q.charges.some(c => c.crewJobId === job.id) && q.charges.filter(c => !c.crewJobId).length === 1, "saving the hire's own charges leaves the crew charge alone");

    // Who can see it
    ok((await f(`/api/rentals/hires/${q.id}`)).status === 403, "freelancers can't open a hire");
    const acme = await db.client.create({ data: { name: "Event Client (test)", type: "corporate" } }); clientIds.push(acme.id);
    await db.user.update({ where: { id: client.id }, data: { clientId: acme.id } });
    await send(m, `/api/rentals/hires/${q.id}`, "PATCH", { clientId: acme.id });
    const c = await login(client.email);
    const mine = (await json(await c("/api/my-hires"))).hires.find(h => h.id === q.id);
    ok(mine && mine.sections.length === 1 && mine.sections[0].name === "Main room" && mine.lines.every(l => "sectionId" in l), "the client sees the hire's sections");
    ok(mine && mine.charges.every(ch => !("unitCost" in ch)) && !("cost" in mine.totals) && !("groups" in mine.totals), "the client never sees what anything costs us, or the margin");
  } finally {
    await db.user.update({ where: { id: client.id }, data: { clientId: null } }).catch(() => {});
    if (entity) { await db.rentalHire.deleteMany({ where: { entityId: entity.id } }); await db.entity.delete({ where: { id: entity.id } }).catch(() => {}); }
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
    await db.client.deleteMany({ where: { id: { in: clientIds } } });
  }
});
