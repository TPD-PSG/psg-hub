import { run } from "./lib.mjs";

// Crew expenses, stage 1 (6 Dec 2026): the rules, crew sending claims from their booking link, and
// the Flex job number on hires and crew jobs. Uses a made-up crew member; nothing is emailed.
export default () => run("crew-expenses", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const C = await import("../lib/crewExpensesCore.ts");

  // ── The rules ────────────────────────────────────────────────────────────
  ok(C.mileageAmount(179, true, 0.55) === 196.9, "Home to Leicester, 179 miles each way, return at 55p = £196.90 (as on the sheet)");
  ok(C.mileageAmount(184 + 188, false, 0.55) === 204.6, "184 + 188 miles one way at 55p = £204.60, worked out in full");
  ok(C.recharge(196.9, 2.5) === 201.82 && C.recharge(0, 2.5) === 0, "the client is recharged the total plus 2.5%");
  const m = C.readClaim({ kind: "mileage", fromPlace: "Home (NG7)", toPlace: "Curve, Leicester", miles: "179", returnTrip: true, shift: "Load in", date: "2026-12-01" }, 0.55);
  ok(m.data?.amount === 196.9 && m.data.mileRate === 0.55 && /Home \(NG7\) to Curve, Leicester and back \(179 miles each way\)/.test(m.data.description) && m.data.shift === "Load in", "a mileage claim works out its own amount and describes the journey");
  ok(C.readClaim({ kind: "mileage", fromPlace: "A", toPlace: "", miles: 10 }, 0.55).error && C.readClaim({ kind: "mileage", fromPlace: "A", toPlace: "B", miles: -3 }, 0.55).error, "mileage needs from, to and the miles");
  const t = C.readClaim({ kind: "train", description: "Home to Coventry RTN", amount: "124" }, 0.55);
  ok(t.data?.amount === 124 && t.data.miles === null, "a train fare keeps its amount");
  ok(C.readClaim({ kind: "other", description: "", amount: 5 }, 0.55).error && C.readClaim({ kind: "other", description: "Parking", amount: "x" }, 0.55).error && C.readClaim({ kind: "hotel", description: "x", amount: 5 }, 0.55).error, "other costs need what and how much; unknown kinds are refused");
  ok(C.readClaim({ kind: "train", description: "x", amount: 5, date: "2099-01-01" }, 0.55).error && C.readClaim({ kind: "train", description: "x", amount: 5, date: "1 Dec" }, 0.55).error, "future or odd dates are refused");
  ok(C.needsReceipt("train") && C.needsReceipt("other") && !C.needsReceipt("mileage"), "receipts for everything but mileage");
  const jpeg = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
  const fakePdf = "data:application/pdf;base64," + Buffer.from("not a pdf").toString("base64");
  ok(C.readReceipt({ name: "r.jpg", dataUrl: jpeg }).file?.mime === "image/jpeg" && C.readReceipt(null).file === null, "a photo of a receipt is read");
  ok(C.readReceipt({ name: "r.pdf", dataUrl: fakePdf }).error && C.readReceipt({ dataUrl: "data:text/html;base64,PGI+" }).error, "…a file that isn't what it says, or isn't a picture or PDF, is refused");
  ok(C.readFlexNumber(" 26-3300 ").value === "26-3300" && C.readFlexNumber("").value === null && C.readFlexNumber("<b>").error, "Flex job numbers look like 26-3300");
  ok(C.projectNumberOf({ offer: { job: { flexNumber: null, hire: { flexNumber: "26-3291", number: "H-2026-004" } } } }) === "26-3291"
    && C.projectNumberOf({ flexNumber: "26-3300", offer: { job: { flexNumber: "26-1", hire: null } } }) === "26-3300"
    && C.projectNumberOf({ offer: { job: { flexNumber: "26-3287", hire: { flexNumber: "26-9" } } } }) === "26-3287", "a typed Flex number wins: the claim's, then its job's, then its hire's");
  ok(C.projectNumberOf({ offer: { job: { hire: { number: "H-2026-004" } } } }) === "H-2026-004" && C.projectNumberOf({ production: { job: { number: "J-2026-407" } } }) === "J-2026-407" && C.projectNumberOf({}) === null, "with no Flex number, the Hub's own hire or job number is used");

  // ── Branding the offer page (6 Dec 2026) ─────────────────────────────────
  const { brandFor } = await import("../lib/crewOfferBrand.ts").catch(() => ({}));
  if (brandFor) {
    const tws = { name: "The Workshop Stoke", phone: "01782 000000", color: "#e4572e", logoMime: "image/png" };
    ok(JSON.stringify(brandFor({ hire: { entity: tws }, production: null })) === JSON.stringify({ name: "The Workshop Stoke", color: "#e4572e", logo: "company", phone: "01782 000000" }), "a hire's page wears its company's logo and colour");
    const b2 = brandFor({ hire: null, production: { entity: { ...tws, color: "red", logoMime: null } } });
    ok(b2.logo === null && b2.color === "#0d1266" && b2.name === "The Workshop Stoke", "a show's company with no logo shows its name; an odd colour falls back to PSG navy");
    const b3 = brandFor({ hire: null, production: { entity: null } });
    ok(b3.logo === "psg" && b3.name === "Production Solutions Group", "no company: PSG's own logo");
  } else ok(false, "brandFor loads");

  // ── From the crew member's booking link ──────────────────────────────────
  const admin = users[3];
  const made = { crewIds: [], jobIds: [] };
  try {
    const prod = await db.production.findFirst({ select: { id: true } });
    const crew = await db.crew.create({ data: { name: "Expenses Test Crew", discipline: "Lighting", email: "expenses-crew@example.test" } });
    const other = await db.crew.create({ data: { name: "Other Test Crew", discipline: "Sound" } });
    made.crewIds.push(crew.id, other.id);
    const job = await db.crewJob.create({ data: { productionId: prod.id, role: "Expenses test LX", date: new Date("2026-12-01T00:00:00Z"), places: 2, payRate: 200 } });
    made.jobIds.push(job.id);
    const tok = "expensesTestToken_" + Date.now().toString(36).padEnd(10, "x");
    const tok2 = "expensesOtherToken_" + Date.now().toString(36).padEnd(10, "y");
    await db.crewOffer.create({ data: { jobId: job.id, crewId: crew.id, token: tok, status: "available" } });
    await db.crewOffer.create({ data: { jobId: job.id, crewId: other.id, token: tok2, status: "booked" } });
    const E = `/api/crew-offer/${tok}/expenses`;
    const post = (body, token = tok) => anon(`/api/crew-offer/${token}/expenses`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

    ok((await anon(E)).status === 409 && (await post({ kind: "mileage", fromPlace: "A", toPlace: "B", miles: 5 })).status === 409, "not booked yet: no expenses");
    await db.crewOffer.update({ where: { token: tok }, data: { status: "booked" } });
    let r = await anon(E);
    let d = await r.json();
    ok(r.status === 200 && d.claims.length === 0 && d.mileRate === 0.55, "booked: they can send expenses, at 55p a mile");
    ok((await anon("/api/crew-offer/not-a-real-token-at-all-xx/expenses")).status === 404, "a wrong link gets nothing");
    const view = await (await anon(`/api/crew-offer/${tok}`)).json();
    ok(view.brand?.color && ["company", "psg", null].includes(view.brand.logo), "the offer comes with its branding");
    ok((await anon("/api/crew-offer/not-a-real-token-at-all-xx/logo")).status === 404, "a wrong link gets no logo");

    ok((await post({ kind: "train", description: "Home to Leicester RTN", amount: 64.5 })).status === 400, "a train fare without its receipt is refused");
    r = await post({ kind: "train", description: "Home to Leicester RTN", amount: 64.5, shift: "Load in", date: "2026-12-01", receipt: { name: "ticket.jpg", dataUrl: jpeg } });
    d = await r.json();
    ok(r.status === 201 && d.claims[0].amount === 64.5 && d.claims[0].receipt && d.claims[0].statusLabel === "Waiting to be checked" && d.claims[0].canRemove, "with the receipt it's sent, waiting to be checked");
    r = await post({ kind: "mileage", fromPlace: "Home", toPlace: "Curve, Leicester", miles: 179, returnTrip: true });
    d = await r.json();
    ok(r.status === 201 && d.claims[0].amount === 196.9 && !d.claims[0].receipt, "mileage needs no receipt and is worked out for them");
    const trainId = d.claims.find(c => c.kind === "train").id;
    const row = await db.crewExpense.findUnique({ where: { id: trainId } });
    ok(row.crewId === crew.id && row.productionId === prod.id && row.source === "crew" && row.status === "submitted", "it's saved against them, the booking and the show");
    const rc = await anon(`/api/crew-offer/${tok}/expenses/${trainId}/receipt`);
    ok(rc.status === 200 && rc.headers.get("content-type") === "image/jpeg" && rc.headers.get("x-content-type-options") === "nosniff", "they can open their own receipt");
    ok((await anon(`/api/crew-offer/${tok2}/expenses/${trainId}/receipt`)).status === 404 && (await anon(`/api/crew-offer/${tok2}/expenses?id=${trainId}`, { method: "DELETE" })).status === 404, "someone else's link can't see or remove it");
    const otherView = await (await anon(`/api/crew-offer/${tok2}/expenses`)).json();
    ok(otherView.claims.length === 0, "…and doesn't list it");

    await db.crewExpense.update({ where: { id: trainId }, data: { status: "queried", checkNote: "Was this an off-peak return?" } });
    d = await (await anon(E)).json();
    const q = d.claims.find(c => c.id === trainId);
    ok(q.statusLabel === "Queried" && q.note === "Was this an off-peak return?" && q.canRemove, "a queried claim shows the question, and can be taken back and re-sent");
    await db.crewExpense.update({ where: { id: trainId }, data: { status: "approved", checkNote: "internal note" } });
    d = await (await anon(E)).json();
    ok(d.claims.find(c => c.id === trainId).note === null && !d.claims.find(c => c.id === trainId).canRemove, "an approved one can't be taken back, and no checker's note shows");
    ok((await anon(`${E}?id=${trainId}`, { method: "DELETE" })).status === 409, "…even by asking directly");
    const mileId = d.claims.find(c => c.kind === "mileage").id;
    r = await anon(`${E}?id=${mileId}`, { method: "DELETE" });
    ok(r.status === 200 && !(await r.json()).claims.some(c => c.id === mileId), "one waiting to be checked can be taken back");

    // ── Flex job numbers on crew jobs and hires ────────────────────────────
    const a = await login(admin.email);
    r = await a(`/api/crew-jobs/${job.id}`, { method: "PATCH", body: JSON.stringify({ flexNumber: "26-3300" }) });
    ok(r.status === 200 && (await db.crewJob.findUnique({ where: { id: job.id } })).flexNumber === "26-3300", "crewing can type a Flex job number on a crew job");
    ok((await a(`/api/crew-jobs/${job.id}`, { method: "PATCH", body: JSON.stringify({ flexNumber: "<script>" }) })).status === 400, "…but not anything");
    const hire = await db.rentalHire.findFirst({ select: { id: true, flexNumber: true } });
    if (hire) {
      r = await a(`/api/rentals/hires/${hire.id}`, { method: "PATCH", body: JSON.stringify({ flexNumber: "26-3291" }) });
      ok(r.status === 200 && (await db.rentalHire.findUnique({ where: { id: hire.id } })).flexNumber === "26-3291", "…and on a hire");
      await db.rentalHire.update({ where: { id: hire.id }, data: { flexNumber: hire.flexNumber } });
    }
  } finally {
    if (made.jobIds.length) await db.crewJob.deleteMany({ where: { id: { in: made.jobIds } } });
    if (made.crewIds.length) await db.crew.deleteMany({ where: { id: { in: made.crewIds } } }); // takes their offers and expenses
    ok((await db.crewExpense.count({ where: { crewId: { in: made.crewIds } } })) === 0, "test claims cleaned up");
  }
});
