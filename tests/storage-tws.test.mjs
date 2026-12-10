import { run } from "./lib.mjs";
import { parseTwsRequest, twsSpaceView, twsWeeks, TwsInputError } from "../lib/storageTwsCore.ts";

// Storage, stage 6 (10 Dec 2026): TWS asking for storage (sees free spaces, never whose things are in the
// others; the storage team approves, offers another or declines; approved use is a confirmed booking on the
// map and in the recharge) and the client login's invoices. Uses a ZT workshop space, ZT- spaces, a ZT
// client and bookings in 2099, all removed at the end.
export default () => run("storage-tws", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const D = s => new Date(`${s}T00:00:00Z`);
  const throws = f => { try { f(); return false; } catch (e) { return e instanceof TwsInputError; } };

  // ── The rules ───────────────────────────────────────────────────────────
  const today = D("2026-12-10");
  const good = { spaceId: 4, startDate: "2027-01-04", endDate: "2027-01-31", forWhat: "Finished pieces" };
  const f = parseTwsRequest(good, today);
  ok(f.spaceId === 4 && !f.wantsInside && f.jobId === null && f.forWhat === "Finished pieces", "a request: a space, dates and what for");
  ok(parseTwsRequest({ ...good, spaceId: null, wantsInside: true }, today).spaceId === null, "or an inside bay, with no space picked");
  ok(throws(() => parseTwsRequest({ ...good, spaceId: null }, today)) && throws(() => parseTwsRequest({ ...good, forWhat: " " }, today)) && throws(() => parseTwsRequest({ ...good, endDate: "2027-01-01" }, today)) && throws(() => parseTwsRequest({ ...good, startDate: "2026-12-01" }, today)) && throws(() => parseTwsRequest({ ...good, endDate: "2029-06-01" }, today)), "refused: no space, nothing said, ending before it starts, in the past, over two years");
  ok(twsWeeks(D("2027-01-04"), D("2027-01-31")) === 4 && twsWeeks(D("2027-01-04"), D("2027-01-04")) === 1 && twsWeeks(D("2027-01-04"), D("2027-02-01")) === 5, "weeks: part weeks count as a week");
  const sp = { id: 1, code: "C01", kind: "container40", stackedOnId: null };
  const cb = { id: 9, status: "live", startDate: D("2026-11-01"), endDate: null, billTo: "client" };
  ok(twsSpaceView(sp, [], null, today).state === "free", "nothing booked: free");
  ok(twsSpaceView(sp, [cb], null, today).state === "inUse" && twsSpaceView(sp, [cb], null, today).note === "Booked", "a client's booking: in use, with no name");
  ok(twsSpaceView(sp, [{ ...cb, startDate: D("2027-02-01") }], null, today).note === "From 1 Feb", "booked later: in use from that day");
  ok(twsSpaceView(sp, [{ ...cb, startDate: D("2027-02-01") }], { start: D("2027-01-04"), end: D("2027-01-31") }, today).state === "free", "free for the dates asked, even if booked after");
  ok(twsSpaceView(sp, [{ ...cb, status: "confirmed", billTo: "tws", startDate: D("2026-12-01"), endDate: D("2027-01-29") }], null, today).note === "Yours until 29 Jan", "TWS's own: yours until when");

  // ── The API ─────────────────────────────────────────────────────────────
  const made = { entity: null, spaces: [], client: null, job: null, bookings: [], invoices: [] };
  const memberPerms = (await db.user.findUnique({ where: { id: member.id } })).permissions;
  const clientWas = (await db.user.findUnique({ where: { id: client.id }, select: { clientId: true } })).clientId;
  try {
    made.entity = await db.entity.create({ data: { name: "ZT Test Workshop", shortName: "ZTW", slug: "zt-ws", hasSpace: true, spaceKind: "workshop" } });
    for (const [code, kind] of [["ZT-1", "container40"], ["ZT-2", "container20"], ["ZT-3", "bay"]]) made.spaces.push((await db.storageSpace.create({ data: { code, kind, x: 10, y: 10 } })).id);
    const [s1, s2, s3] = made.spaces;
    made.client = await db.client.create({ data: { name: "ZT Secret Client", type: "other" } });
    made.job = await db.job.create({ data: { number: "ZT-TEST-J1", title: "ZT build", jobType: "workshop", entityId: made.entity.id } });
    const cBooking = await db.storageBooking.create({ data: { number: "ZT-C1", status: "live", clientId: made.client.id, startDate: D("2099-01-04"), endDate: D("2099-03-31"), spaces: { create: [{ spaceId: s2, weeklyRate: 50 }] } } });
    made.bookings.push(cBooking.id);

    const A = await login(admin.email), C = await login(client.email);
    const api = "/api/spaces/zt-ws/storage-requests";
    let r = await A(`${api}?from=2099-03-02&until=2099-03-29`), j = await json(r);
    const v = id => j.spaces?.find(s => s.id === id);
    ok(r.status === 200 && v(s1)?.state === "free" && v(s2)?.state === "inUse" && j.jobs.some(x => x.id === made.job.id), "TWS sees which spaces are free for its dates, and its builds");
    ok(!JSON.stringify(j).includes("ZT Secret Client") && !JSON.stringify(j).includes("ZT-C1"), "never whose things are in the others");
    ok((await C(api)).status === 403, "a client login can't see it");

    const M = await login(member.email);
    ok((await M("/api/storage/tws-requests")).status === 403, "staff without Storage can't answer");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "storage"], allProductions: false }) } });
    const M2 = await login(member.email);
    const ask = b => A(api, { method: "POST", body: JSON.stringify(b) });
    r = await ask({ spaceId: s2, startDate: "2099-03-02", endDate: "2099-03-29", forWhat: "ZT pieces" });
    ok(r.status === 400, "a space booked on those dates can't be asked for");
    r = await ask({ spaceId: s1, startDate: "2099-03-02", endDate: "2099-03-29", jobId: made.job.id, forWhat: "ZT finished pieces" }); j = await json(r);
    const req1 = j.request;
    ok(r.status === 201 && req1?.status === "waiting" && req1.space?.code === "ZT-1" && req1.job?.number === "ZT-TEST-J1", "TWS asks for ZT-1 for March and a build");

    ok((await db.notification.count({ where: { userId: member.id, title: "Storage request from ZTW" } })) > 0, "the storage team hears about it");
    j = await json(await M2("/api/storage/tws-requests"));
    ok(j.requests?.some(x => x.id === req1.id && x.entity.shortName === "ZTW"), "the storage team sees it");

    const decide = b => M2("/api/storage/tws-requests", { method: "POST", body: JSON.stringify(b) });
    ok((await decide({ id: req1.id, action: "approve", spaceId: s3 })).status === 400, "approving a different space than asked: offer it instead");
    r = await decide({ id: req1.id, action: "approve", spaceId: s1 }); j = await json(r);
    const b1 = j.booking ? await db.storageBooking.findUnique({ where: { id: j.booking.id }, include: { spaces: true } }) : null;
    if (b1) made.bookings.push(b1.id);
    ok(r.status === 200 && b1?.status === "confirmed" && b1.billTo === "tws" && b1.depositWeeks === 0 && b1.minWeeks === 4 && b1.spaces[0]?.weeklyRate === 90 && b1.spaces[0].spaceId === s1, "approved: a confirmed booking on ZT-1, billed to TWS, 4 weeks at the 40ft rate, no deposit");
    ok((await db.storageTwsRequest.findUnique({ where: { id: req1.id } })).status === "approved" && (await db.notification.count({ where: { userId: admin.id, title: "Storage approved: ZT-1" } })) > 0, "the request shows approved, and TWS hears");
    ok((await decide({ id: req1.id, action: "decline", reply: "x" })).status === 400, "an answered request can't be answered again");

    j = await json(await M2("/api/storage/spaces"));
    ok(j.spaces?.find(s => s.id === s1)?.booking?.state === "Reserved", "it's on the map");
    j = await json(await M2("/api/storage/billing?month=2099-03"));
    const twsPct = (await json(await M2("/api/storage/rates"))).rates?.twsPct ?? 100;
    const re = (j.charges ?? []).find(c => c.kind === "recharge");
    const mine = re?.lines.filter(l => l.bookingId === b1?.id) ?? [];
    ok(mine.length === 1 && mine[0].quantity === 4 && mine[0].amount === Math.round(4 * 90 * twsPct) / 100, "and in March's recharge to TWS (4 weeks at the internal rate)");
    j = await json(await A(`${api}?from=2099-03-02&until=2099-03-29`));
    ok(j.spaces?.find(s => s.id === s1)?.state === "tws", "TWS now sees ZT-1 as its own");

    // An inside bay: the storage team picks the space and gives the rate
    r = await ask({ wantsInside: true, startDate: "2099-03-02", endDate: "2099-03-15", forWhat: "ZT soft goods" }); const req2 = (await json(r)).request;
    ok((await decide({ id: req2.id, action: "approve", spaceId: s3 })).status === 400, "an inside bay with no rate card price needs a weekly rate");
    r = await decide({ id: req2.id, action: "approve", spaceId: s3, weeklyRate: 40 }); j = await json(r);
    if (j.booking) made.bookings.push(j.booking.id);
    ok(r.status === 200 && (await db.storageBookingSpace.findFirst({ where: { bookingId: j.booking?.id } }))?.weeklyRate === 40, "approved on ZT-3 at the rate given");

    // Offer another space; TWS takes it
    r = await ask({ spaceId: s1, startDate: "2099-04-06", endDate: "2099-04-19", forWhat: "ZT April" }); const req3 = (await json(r)).request;
    r = await decide({ id: req3.id, action: "offer", spaceId: s2, reply: "ZT-1 is going for repair" });
    ok(r.status === 200 && (await db.storageTwsRequest.findUnique({ where: { id: req3.id } })).status === "offered", "the storage team offers ZT-2 instead");
    j = await json(await A(api));
    ok(j.requests?.find(x => x.id === req3.id)?.offeredSpace?.code === "ZT-2" && (await db.notification.count({ where: { userId: admin.id, title: "Storage: PSG offered ZT-2 instead" } })) > 0, "TWS sees the offer and hears about it");
    r = await A(api, { method: "PATCH", body: JSON.stringify({ id: req3.id, action: "accept" }) }); j = await json(r);
    const r3 = await db.storageTwsRequest.findUnique({ where: { id: req3.id }, include: { booking: { include: { spaces: true } } } });
    if (r3.bookingId) made.bookings.push(r3.bookingId);
    ok(r.status === 200 && r3.status === "approved" && r3.booking?.spaces[0]?.spaceId === s2 && r3.decidedById === member.id, "TWS takes it: booked on ZT-2 (decided by whoever offered)");

    // Decline needs a reason; TWS can withdraw
    r = await ask({ spaceId: s1, startDate: "2099-05-03", endDate: "2099-05-16", forWhat: "ZT May" }); const req4 = (await json(r)).request;
    ok((await decide({ id: req4.id, action: "decline" })).status === 400, "declining needs a reason");
    r = await decide({ id: req4.id, action: "decline", reply: "Yard closed in May" });
    ok(r.status === 200 && (await db.storageTwsRequest.findUnique({ where: { id: req4.id } })).reply === "Yard closed in May", "declined, with the reason TWS sees");
    r = await ask({ spaceId: s1, startDate: "2099-06-07", endDate: "2099-06-20", forWhat: "ZT June" }); const req5 = (await json(r)).request;
    r = await A(api, { method: "PATCH", body: JSON.stringify({ id: req5.id, action: "withdraw" }) });
    ok(r.status === 200 && (await db.storageTwsRequest.findUnique({ where: { id: req5.id } })).status === "withdrawn", "TWS withdraws a request");
    ok((await A(api, { method: "PATCH", body: JSON.stringify({ id: req5.id, action: "withdraw" }) })).status === 400, "and can't withdraw it twice");

    // ── The client login's invoices ──────────────────────────────────────
    const inv = await db.companyInvoice.create({ data: { type: "sales", status: "sent", description: "ZT deposit", party: "ZT Secret Client", number: "ZT-INV-1", clientId: made.client.id, issueDate: D("2026-01-01"), dueDate: D("2026-01-02"), netAmount: 100, vatAmount: 20, paidAmount: 0 } });
    const draft = await db.companyInvoice.create({ data: { type: "sales", status: "draft", description: "ZT draft", party: "ZT Secret Client", clientId: made.client.id, netAmount: 50, vatAmount: 10, paidAmount: 0 } });
    const other = await db.companyInvoice.create({ data: { type: "sales", status: "sent", description: "ZT other", party: "Someone else", number: "ZT-INV-2", netAmount: 50, vatAmount: 10, paidAmount: 0 } });
    made.invoices.push(inv.id, draft.id, other.id);
    await db.storageBooking.update({ where: { id: cBooking.id }, data: { depositInvoiceId: inv.id } });
    const cb2 = await db.storageBooking.create({ data: { number: "ZT-C2", status: "quote", clientId: made.client.id, startDate: D("2099-06-01"), depositInvoiceId: draft.id } });
    made.bookings.push(cb2.id);
    await db.user.update({ where: { id: client.id }, data: { clientId: made.client.id } });
    const C2 = await login(client.email);
    j = await json(await C2("/api/my-storage"));
    const mineInv = j.invoices ?? [];
    ok(mineInv.length === 1 && mineInv[0].number === "ZT-INV-1" && mineInv[0].total === 120 && /Deposit/.test(mineInv[0].what) && mineInv[0].state === "overdue", "the client sees its issued storage invoice (overdue), not drafts");
    ok((await C2(`/api/my-storage/invoices/${inv.id}`)).status === 200, "and can open its PDF");
    ok((await C2(`/api/my-storage/invoices/${other.id}`)).status === 404 && (await C2(`/api/my-storage/invoices/${draft.id}`)).status === 404, "but not someone else's, or a draft");
  } finally {
    const ids = made.bookings;
    await db.storageTwsRequest.deleteMany({ where: { OR: [{ entityId: made.entity?.id ?? -1 }, { bookingId: { in: ids } }] } });
    await db.storageBooking.updateMany({ where: { id: { in: ids } }, data: { depositInvoiceId: null } });
    const runs = await db.storageChargeLine.findMany({ where: { bookingId: { in: ids } }, select: { chargeId: true } });
    if (runs.length) await db.storageCharge.deleteMany({ where: { id: { in: runs.map(x => x.chargeId) } } });
    await db.storageBooking.deleteMany({ where: { id: { in: ids } } });
    await db.storageBooking.deleteMany({ where: { number: { in: ["ZT-C1", "ZT-C2"] } } });
    await db.companyInvoice.deleteMany({ where: { id: { in: made.invoices } } });
    await db.storageSpace.deleteMany({ where: { id: { in: made.spaces } } });
    if (made.job) await db.job.delete({ where: { id: made.job.id } }).catch(() => {});
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client.id } }).catch(() => {});
    await db.notification.deleteMany({ where: { OR: [{ title: { startsWith: "Storage request from ZTW" } }, { title: { startsWith: "Storage approved: ZT-" } }, { title: { startsWith: "Storage: PSG offered ZT-" } }, { title: "Storage request: not possible", body: "Yard closed in May" }, { title: { startsWith: "ZTW took" } }] } });
    await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } });
    await db.user.update({ where: { id: client.id }, data: { clientId: clientWas } });
  }
});
