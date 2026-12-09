import { run } from "./lib.mjs";
import { depositState, invoicePaid, needsDeposit, mustClearBy, actionsFor } from "../lib/storageBookingCore.ts";

// Storage, stage 3 (9 Dec 2026): deposits. Confirming raises a draft invoice in Finance; items can't go
// in until it's paid (or an admin marks it cleared); weeks used count down; a warning 4 weeks before it
// runs out. Uses its own ZD- spaces, a ZD client and its bookings and invoices, all removed at the end.
export default () => run("storage-deposits", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const D = s => new Date(`${s}T00:00:00Z`);
  const iso = d => new Date(d).toISOString().slice(0, 10);

  // ── The rules ───────────────────────────────────────────────────────────
  const bk = (o = {}) => ({ status: "live", startDate: D("2027-01-11"), depositWeeks: 12, endDate: null, depositClearedAt: D("2027-01-05"), ...o });
  let d = depositState(bk(), D("2027-01-10"));
  ok(d.weeksUsed === 0 && d.weeksLeft === 12 && iso(d.coversTo) === "2027-04-04" && d.label === "12 of 12 weeks left", "before it starts: no weeks used, covers to Sun 4 Apr");
  d = depositState(bk(), D("2027-01-11"));
  ok(d.weeksUsed === 1 && d.weeksLeft === 11, "a week counts as used once it starts");
  d = depositState(bk(), D("2027-03-07"));
  ok(d.weeksUsed === 8 && !d.runsOutSoon, "8 weeks in: not warned yet");
  d = depositState(bk(), D("2027-03-08"));
  ok(d.weeksUsed === 9 && d.weeksLeft === 3 && d.runsOutSoon, "4 weeks before it runs out: warned");
  d = depositState(bk(), D("2027-04-05"));
  ok(d.runOut && !d.runsOutSoon && d.weeksLeft === 0 && d.label === "Used up", "after the last covered day: used up");
  ok(!depositState(bk({ endDate: D("2027-03-28") }), D("2027-03-20")).runsOutSoon, "no warning when the booking ends inside the deposit");
  ok(!depositState(bk({ depositClearedAt: null }), D("2027-01-01")).cleared && depositState(bk({ depositClearedAt: null }), D("2027-01-01")).label === "Not cleared", "not cleared until it's paid or ticked");
  ok(depositState(bk({ depositWeeks: 0, depositClearedAt: null })).cleared && !needsDeposit({ depositWeeks: 0 }), "no deposit weeks: nothing to wait for");
  ok(invoicePaid({ netAmount: 100, vatAmount: 20, paidAmount: 120, status: "sent" }) && !invoicePaid({ netAmount: 100, vatAmount: 20, paidAmount: 60, status: "sent" }) && !invoicePaid({ netAmount: 100, vatAmount: 20, paidAmount: 120, status: "paid", voidedAt: new Date() }), "paid in full counts; part-paid or void doesn't");
  ok(actionsFor("confirmed").includes("depositCleared"), "a confirmed booking can have its deposit marked cleared");

  // ── The API ─────────────────────────────────────────────────────────────
  const A = await login(admin.email);
  const memberPerms = (await db.user.findUnique({ where: { id: member.id } })).permissions;
  const made = { spaces: [], bookings: [], invoices: [], client: null };
  const post = (as, url, body) => as(url, { method: "POST", body: JSON.stringify(body) });
  const book = async (as, body) => { const j = await json(await post(as, "/api/storage/bookings", body)); if (j.booking) made.bookings.push(j.booking.id); return j.booking; };
  const act = async (as, id, body) => { const r = await post(as, `/api/storage/bookings/${id}/action`, body); return { r, j: await json(r) }; };
  try {
    made.client = await db.client.create({ data: { name: "ZD Deposit Client", type: "other" } });
    for (const [code, kind] of [["ZD-1", "container40"], ["ZD-2", "container20"], ["ZD-3", "container20"], ["ZD-4", "container20"]]) made.spaces.push((await db.storageSpace.create({ data: { code, kind, x: 10, y: 10 } })).id);
    const [s40, s20a, s20b, s20c] = made.spaces;
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "storage"], allProductions: false }) } });
    const M = await login(member.email);

    // Confirm: the deposit and unloading go to Finance as a draft invoice
    const b1 = await book(M, { clientId: made.client.id, startDate: "2099-01-12", minWeeks: 12, depositWeeks: 8, unloadStaff: 2, unloadHours: 3, loadOutStaff: 0, spaces: [{ spaceId: s40, weeklyRate: 90 }] });
    let { r, j } = await act(M, b1.id, { action: "confirm" });
    const inv = j.booking?.depositInvoice;
    if (inv) made.invoices.push(inv.id);
    ok(r.status === 200 && j.booking.status === "confirmed" && inv?.status === "draft" && /Finance/.test(j.invoiceNote ?? ""), "confirming raises a draft deposit invoice in Finance");
    const row = inv ? await db.companyInvoice.findUnique({ where: { id: inv.id }, include: { lines: { orderBy: { sortOrder: "asc" } } } }) : null;
    ok(row?.netAmount === 940 && row.vatAmount === 188 && row.lines.length === 2 && row.lines[0].quantity === 8 && row.lines[0].unitPrice === 90 && row.lines[1].unitPrice === 220, "the invoice: 8 weeks × £90 + unloading 2 staff × 4 hours (£940 + VAT)");
    ok(row?.type === "sales" && row.clientId === made.client.id && row.reference === b1.number && iso(row.dueDate) === iso(mustClearBy(D("2099-01-12"))), "it's a sales invoice to the client, referenced by the booking, due the working day before");
    ok((await db.notification.count({ where: { title: `Storage deposit to invoice: ${b1.number}` } })) > 0, "Finance hears there's a deposit to invoice");

    // Items can't go in until it clears
    ({ r, j } = await act(M, b1.id, { action: "live" }));
    ok(r.status === 409 && /deposit has cleared/.test(j.error), "items can't go in while the deposit is unpaid");
    ({ r } = await act(M, b1.id, { action: "depositCleared", date: "2099-01-05" }));
    ok(r.status === 403, "staff can't mark a deposit cleared by hand (admins only)");

    // Finance records it paid: the booking picks it up
    await db.companyInvoice.update({ where: { id: inv.id }, data: { status: "paid", paidAmount: 1128, paidAt: D("2099-01-06"), number: "ZD-TEST-1" } });
    j = await json(await M(`/api/storage/bookings/${b1.id}`));
    ok(iso(j.booking.depositClearedAt) === "2099-01-06" && j.booking.depositClearedBy === "Invoice paid", "when Finance marks the invoice paid, the deposit shows cleared that day");
    ({ r, j } = await act(M, b1.id, { action: "live" }));
    ok(r.status === 200 && j.booking.status === "live", "once cleared, the items can go in");
    ({ r } = await act(M, b1.id, { action: "confirm" }));
    ok(r.status === 409, "a live booking isn't confirmed twice (no second invoice)");
    ok((await db.companyInvoice.count({ where: { reference: b1.number } })) === 1, "one deposit invoice per booking");

    // An admin marks one cleared by hand
    const b2 = await book(M, { clientId: made.client.id, startDate: "2099-03-02", depositWeeks: 10, unloadStaff: 0, loadOutStaff: 0, spaces: [{ spaceId: s20a, weeklyRate: 50 }] });
    ({ j } = await act(M, b2.id, { action: "confirm" }));
    if (j.booking?.depositInvoice) made.invoices.push(j.booking.depositInvoice.id);
    ok(j.booking?.depositInvoice && (await db.companyInvoiceLine.count({ where: { invoiceId: j.booking.depositInvoice.id } })) === 1, "no unloading staff: the invoice is just the deposit");
    ({ r, j } = await act(A, b2.id, { action: "depositCleared", date: "2099-02-20" }));
    ok(r.status === 200 && iso(j.booking.depositClearedAt) === "2099-02-20" && /by hand/.test(j.booking.depositClearedBy), "an admin marks a deposit cleared by hand, with the date");
    ({ r } = await act(A, b2.id, { action: "depositCleared", date: "2099-02-21" }));
    ok(r.status === 409, "a cleared deposit isn't cleared twice");

    // No deposit: no invoice, nothing to wait for
    const b3 = await book(M, { clientId: made.client.id, startDate: "2099-05-04", depositWeeks: 0, unloadStaff: 0, loadOutStaff: 0, spaces: [{ spaceId: s20b, weeklyRate: 50 }] });
    ({ j } = await act(M, b3.id, { action: "confirm" }));
    ok(j.booking?.status === "confirmed" && !j.booking.depositInvoice, "no deposit and no unloading: no invoice");
    ({ r } = await act(M, b3.id, { action: "live" }));
    ok(r.status === 200, "with no deposit the items can go in straight away");

    // Cancelling a confirmed booking takes its draft invoice back out of Finance
    const b4 = await book(M, { clientId: made.client.id, startDate: "2099-09-07", depositWeeks: 8, unloadStaff: 0, loadOutStaff: 0, spaces: [{ spaceId: s20c, weeklyRate: 50 }] });
    ({ j } = await act(M, b4.id, { action: "confirm" }));
    const draftId = j.booking?.depositInvoice?.id;
    if (draftId) made.invoices.push(draftId);
    ({ r, j } = await act(M, b4.id, { action: "cancel" }));
    ok(r.status === 200 && draftId && !(await db.companyInvoice.findUnique({ where: { id: draftId } })) && /removed/.test(j.invoiceNote ?? ""), "cancelling removes a draft deposit invoice");
    const issued = await db.companyInvoice.findUnique({ where: { id: inv.id } });
    ok(!!issued, "an issued deposit invoice is never deleted");

    // The bookings list shows where each deposit is
    const list = await json(await M("/api/storage/bookings"));
    const one = list.bookings?.find(x => x.id === b2.id);
    ok(one?.depositClearedAt && one.depositInvoice?.status === "draft", "the bookings list carries each deposit's state and invoice");
  } finally {
    await db.storageBooking.deleteMany({ where: { id: { in: made.bookings } } });
    await db.companyInvoice.deleteMany({ where: { id: { in: made.invoices } } });
    await db.storageSpace.deleteMany({ where: { id: { in: made.spaces } } });
    await db.notification.deleteMany({ where: { title: { startsWith: "Storage deposit to invoice: ST-" }, body: { startsWith: "ZD Deposit Client" } } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client.id } }).catch(() => {});
    await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } });
  }
});
