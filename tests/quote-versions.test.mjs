import { run } from "./lib.mjs";

// Duplicate hire and quote versions (3 Dec 2026). Duplicating makes a new quote with the same kit,
// charges, sections and crew needed, moved to new dates. Sending a quote keeps it as v1, v2…; an old
// version's PDF can be had again, or the hire put back to it; the client sees the last sent version and
// their acceptance names it.
export default () => run("quote-versions", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member] = users;
  const m = await login(member.email), f = await login(free.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let entity = null, acme = null;
  const crewIds = [];
  try {
    entity = await db.entity.create({ data: { name: "Quote versions co", slug: "quote-versions", hasSpace: true, spaceKind: "rentals" } });
    acme = await db.client.create({ data: { name: "Versions Client (test)", type: "corporate", billingEmail: "accounts@versions.example.test" } });
    await db.user.update({ where: { id: client.id }, data: { clientId: acme.id } });
    const c = await login(client.email);
    const S = "/api/spaces/quote-versions/rentals";
    const lamp = await json(await send(m, `${S}/products`, "POST", { name: "Version lamp", category: "Lighting", dayRate: 50, count: 6 }));
    const desk = await json(await send(m, `${S}/products`, "POST", { name: "Version desk", category: "Lighting", dayRate: 200, count: 1 }));
    let hire = await json(await send(m, `${S}/hires`, "POST", {
      title: "Versions gala", clientId: acme.id, outDate: "2099-05-10", returnDate: "2099-05-12", validUntil: "2099-04-01", customerPo: "PO-1", notes: "Internal note", terms: "Our terms",
      sections: [{ name: "Ballroom" }, { name: "Foyer", outDate: "2099-05-11", returnDate: "2099-05-12" }],
      lines: [{ productId: lamp.id, quantity: 4, section: 0 }, { productId: desk.id, quantity: 1, section: 1, unitPrice: 300 }],
      charges: [{ description: "Delivery", quantity: 1, unitPrice: 80, unitCost: 40, section: 0 }],
    }));
    const H = `/api/rentals/hires/${hire.id}`;
    ok(hire.versions.length === 0 && hire.quoteChanged === null, "a new quote has no versions");

    // ── Versions ─────────────────────────────────────────────────────────────
    ok((await send(f, `${H}/versions`, "POST", { sent: true })).status === 403, "a freelancer can't keep versions");
    let r = await send(m, H, "PATCH", { quoteSent: true }); // the old "Mark quote as sent" keeps v1
    hire = await json(r);
    ok(r.status === 200 && hire.versions.length === 1 && hire.versions[0].number === 1 && hire.versions[0].sentAt && hire.quoteSentAt && hire.quoteChanged === false, "sending the quote keeps it as v1");
    const v1net = hire.versions[0].netAmount;
    // 4 lamps × £50 × 3 days + desk £300 own price + delivery £80 = £980
    ok(v1net === 980 && hire.versions[0].grossAmount === 1176, "v1 keeps what it came to");
    r = await send(m, `${H}/versions`, "POST", { sent: true });
    ok(r.status === 201 && (await json(r)).versions.length === 1, "sending again with nothing changed doesn't make another");
    hire = await json(await send(m, H, "PATCH", { notes: "Changed note", charges: [{ description: "Delivery", quantity: 1, unitPrice: 80, unitCost: 55, section: 0 }] }));
    ok(hire.quoteChanged === false, "internal notes and our costs aren't a change to the quote");
    hire = await json(await send(m, H, "PATCH", { lines: [{ productId: lamp.id, quantity: 6, section: 0 }, { productId: desk.id, quantity: 1, section: 1, unitPrice: 300 }] }));
    ok(hire.quoteChanged === true, "changing the kit shows it's changed since v1");
    // The client sees the quote as last sent, not unsent changes
    const mine = async () => (await json(await c("/api/my-hires"))).hires.find(x => x.id === hire.id);
    let seen = await mine();
    ok(seen.version === 1 && seen.lines.find(l => l.product.name === "Version lamp").quantity === 4 && seen.totals.net === 980, "the client sees v1 as it was sent, not the changes since");
    ok(seen.charges.every(ch => !("unitCost" in ch)) && !("notes" in seen), "…with nothing of our costs or notes");
    r = await send(m, `${H}/versions`, "POST", { note: "Option with more lamps" });
    let v = await json(r);
    ok(r.status === 201 && v.version === 2 && !v.versions[0].sentAt && v.versions[0].note === "Option with more lamps", "it can be kept as v2 without sending");
    hire = await json(await m(H));
    ok(hire.quoteChanged === false && hire.versions.length === 2, "…and then it's no longer changed");
    hire = await json(await send(m, `${H}/versions`, "POST", { sent: true }).then(() => m(H)));
    ok(hire.versions.length === 2 && hire.versions[0].sentAt, "sending v2 marks it sent rather than making v3");
    seen = await mine();
    ok(seen.version === 2 && seen.lines.find(l => l.product.name === "Version lamp").quantity === 6, "once v2 is sent the client sees v2");
    const sent = await Promise.all([send(m, H, "PATCH", { discountPct: 10 }).then(() => Promise.all([send(m, `${H}/versions`, "POST", { sent: true }), send(m, `${H}/versions`, "POST", { sent: true })]))]);
    ok(sent[0].every(x => x.status === 201) && (await db.rentalQuoteVersion.count({ where: { hireId: hire.id } })) === 3, "two sends at once make one new version");

    // A version as it was, for its PDF
    r = await m(`${H}/versions/1`);
    const snap = await json(r);
    ok(r.status === 200 && snap.hire.lines.find(l => l.productId === lamp.id).quantity === 4 && snap.hire.number === hire.number && snap.hire.entity && snap.hire.sections.length === 2 && snap.hire.discountPct === null, "v1 is kept as it was");
    ok(!("notes" in snap.hire), "a version doesn't keep our internal notes");
    ok((await f(`${H}/versions/1`)).status === 403 && (await m(`${H}/versions/99`)).status === 404, "versions are for the team, and only ones that exist");

    // Going back to v1: the screen loads it, then saves it as the hire
    const back = snap.hire;
    hire = await json(await send(m, H, "PATCH", { discountPct: back.discountPct, sections: back.sections.map(s => ({ id: s.id, name: s.name, outDate: s.outDate, returnDate: s.returnDate, chargeDays: s.chargeDays })),
      lines: back.lines.map(l => ({ productId: l.productId, quantity: l.quantity, unitPrice: l.unitPrice, section: back.sections.findIndex(s => s.id === l.sectionId) })),
      charges: back.charges.map(ch => ({ description: ch.description, quantity: ch.quantity, unitPrice: ch.unitPrice, unitCost: ch.unitCost, section: back.sections.findIndex(s => s.id === ch.sectionId) })) }));
    ok(hire.totals.net === v1net && hire.quoteChanged === true, "putting v1 back brings back its total (and it's changed since v3)");

    // The client accepts: the version they were last sent is noted
    hire = await json(await send(m, `${H}/versions`, "POST", { sent: true }).then(() => m(H)));
    r = await send(c, `/api/my-hires/${hire.id}/accept`, "POST");
    ok(r.status === 200 && (await db.rentalHire.findUnique({ where: { id: hire.id } })).acceptedVersion === 4, "the client's acceptance names the version they were sent");
    const list = await json(await m(S));
    ok(list.hires.find(x => x.id === hire.id)?.acceptedVersion === 4, "the hires list shows which version was accepted");

    // Confirmed: no more versions
    await send(m, H, "PATCH", { status: "confirmed", allowShort: true });
    ok((await send(m, `${H}/versions`, "POST", { sent: true })).status === 400, "only a quote has versions");

    // ── Duplicate ────────────────────────────────────────────────────────────
    const job = await json(await send(m, "/api/crew-jobs", "POST", { hireId: hire.id, role: "Version tech", date: "2099-05-11", places: 2, payRate: 150, chargeRate: 250, sectionId: hire.sections[1].id }));
    const crew = await db.crew.create({ data: { name: "Version Crew", discipline: "Lighting" } });
    crewIds.push(crew.id);
    await db.crewOffer.create({ data: { jobId: job.id, crewId: crew.id, token: `qv-${Date.now()}`, status: "booked" } });
    await db.rentalSubHire.create({ data: { hireId: hire.id, productId: desk.id, description: "Version desk", quantity: 1, supplierName: "Other co" } });
    ok((await send(f, `${H}/duplicate`, "POST", {})).status === 403, "a freelancer can't duplicate a hire");
    ok((await send(m, `${H}/duplicate`, "POST", { title: "  " })).status === 400 && (await send(m, `${H}/duplicate`, "POST", { outDate: "nope" })).status === 400, "the copy needs a name and real dates");
    r = await send(m, `${H}/duplicate`, "POST", { title: "Versions gala 2100", outDate: "2100-05-10" });
    const copy = await json(r);
    const was = await json(await m(H));
    ok(r.status === 201 && copy.id !== was.id && copy.number !== was.number && copy.status === "quote" && copy.copiedFrom === was.number && copy.title === "Versions gala 2100", "the copy is a new quote, saying where it came from");
    ok(copy.outDate.slice(0, 10) === "2100-05-10" && copy.returnDate.slice(0, 10) === "2100-05-12", "its return date moves with the new out date");
    ok(copy.sections.length === 2 && copy.sections[1].outDate.slice(0, 10) === "2100-05-11" && copy.sections.every(s => !was.sections.some(w => w.id === s.id)), "its sections are its own, with their dates moved too");
    ok(copy.totals.net === was.totals.net && copy.lines.length === 2 && copy.lines.every(l => copy.sections.some(s => s.id === l.sectionId)), "the same kit and prices, in the same sections (no crew booked yet)");
    ok(copy.charges.length === 1 && copy.charges[0].unitCost === 40 && !copy.charges.some(ch => ch.crewJobId), "its own charges come; crew charges wait for bookings");
    const jobs = await db.crewJob.findMany({ where: { hireId: copy.id }, include: { offers: true } });
    ok(jobs.length === 1 && jobs[0].date.toISOString().slice(0, 10) === "2100-05-11" && jobs[0].offers.length === 0 && jobs[0].sectionId === copy.sections[1].id, "the crew needed comes, on the moved day, with no one booked");
    ok(copy.clientId === acme.id && copy.terms === "Our terms" && copy.notes === "Changed note" && copy.discountPct === was.discountPct, "the client, terms and notes come");
    ok(copy.customerPo === null && copy.quoteSentAt === null && copy.acceptedAt === null && copy.versions.length === 0 && copy.subHires.length === 0 && copy.financeFlags.length === 0, "the PO, sending, acceptance, versions and sub-hires stay on the old one");
    ok(copy.validUntil && new Date(copy.validUntil) > new Date(), "the copy gets a fresh valid-until");
    r = await send(m, `${H}/duplicate`, "POST", {});
    const same = await json(r);
    ok(r.status === 201 && same.title === "Versions gala (copy)" && same.outDate === was.outDate, "with nothing given it's a copy on the same dates");
  } finally {
    await db.user.update({ where: { id: client.id }, data: { clientId: null } }).catch(() => {});
    await db.notification.deleteMany({ where: { title: { contains: "Versions Client (test)" } } });
    if (entity) { await db.rentalHire.deleteMany({ where: { entityId: entity.id } }); await db.entity.delete({ where: { id: entity.id } }).catch(() => {}); }
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
    if (acme) await db.client.delete({ where: { id: acme.id } }).catch(() => {});
  }
});
