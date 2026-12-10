import { run } from "./lib.mjs";
import { chargeState, defaultMonth, groupCharges, monthBounds, planBooking, runCsv, runDueDate, runWeekly } from "../lib/storageBillingCore.ts";
import { parseBooking } from "../lib/storageBookingCore.ts";

// Storage, stage 5 (10 Dec 2026): the billing run. Weeks after the deposit, billed monthly in advance and
// never twice; loading staff from moves; one invoice per client; TWS recharged; Rentals free. Uses its own
// ZB- spaces, a ZB client, bookings in 2099, and removes its runs, invoices and notifications at the end.
export default () => run("storage-billing", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const D = s => new Date(`${s}T00:00:00Z`);
  const iso = d => (d ? new Date(d).toISOString().slice(0, 10) : null);
  const R = { minCallHours: 4, twsPct: 50 };

  // ── The rules ───────────────────────────────────────────────────────────
  const bk = (o = {}) => ({
    id: 1, number: "ST-27-001", status: "live", billTo: "client", startDate: D("2027-01-04"), endDate: null, minWeeks: 12, depositWeeks: 8, discountPct: 0,
    staffRate: 27.5, unloadStaff: 2, depositClearedAt: D("2026-12-30"), contactName: null, client: { id: 7, name: "ZB Client" }, production: null,
    spaces: [{ weeklyRate: 90, space: { code: "C01", kind: "container40" } }], billedTo: null, moves: [], ...o,
  });
  let p = planBooking(bk(), "2027-01", R);
  ok(p.lines.length === 0 && iso(p.coveredTo) === "2027-02-28", "inside the deposit: nothing billed (covers to Sun 28 Feb)");
  p = planBooking(bk(), "2027-03", R);
  ok(p.lines.length === 1 && p.lines[0].quantity === 5 && p.lines[0].amount === 450 && iso(p.lines[0].periodFrom) === "2027-03-01" && iso(p.lines[0].periodTo) === "2027-04-04", "in advance: every week starting by 31 Mar, from the day after the deposit (5 × £90)");
  p = planBooking(bk({ billedTo: D("2027-04-04") }), "2027-04", R);
  ok(p.lines[0]?.quantity === 4 && iso(p.lines[0].periodFrom) === "2027-04-05", "the next month starts after what's already billed");
  ok(planBooking(bk({ billedTo: D("2027-05-02") }), "2027-04", R).lines.length === 0, "weeks already billed aren't billed again");
  p = planBooking(bk({ billedTo: D("2027-04-04"), endDate: D("2027-04-14") }), "2027-04", R);
  ok(p.lines.length === 2 && p.lines[0].quantity === 1 && p.lines[1].quantity === 3 && p.lines[1].unitPrice === 12.86 && p.lines[1].amount === 38.58 && p.checks.includes("part"), "an end date mid-week: 1 week, then 3 days at the daily rate, flagged as a part week");
  p = planBooking(bk({ endDate: D("2027-02-10"), status: "ending" }), "2027-03", R);
  ok(p.lines[0]?.quantity === 4 && iso(p.lines[0].periodTo) === "2027-03-28" && p.checks.includes("early"), "leaving early: still billed to the end of the minimum term");
  ok(planBooking(bk({ discountPct: 10 }), "2027-03", R).lines[0].unitPrice === 81, "the long-term discount comes off the weekly fee");
  ok(planBooking(bk({ depositClearedAt: null, status: "confirmed" }), "2027-01", R).checks.includes("deposit"), "a deposit not cleared is flagged");
  ok(planBooking(bk({ client: null, contactName: null }), "2027-03", R).checks.includes("noParty"), "no client or contact: flagged, nobody to invoice");
  ok(planBooking(bk({ status: "quote" }), "2027-03", R).lines.length === 0, "a quote isn't billed");
  p = planBooking(bk({ billTo: "tws", client: null }), "2027-01", R);
  ok(p.lines[0]?.quantity === 4 && p.lines[0].unitPrice === 45 && p.party === "TWS", "TWS: no deposit, recharged from the start at the internal rate (50% here)");
  p = planBooking(bk({ billTo: "rentals", moves: [{ id: 9, direction: "out", date: D("2027-01-20"), staff: 2, hours: 4, finishedAt: D("2027-01-20"), billed: false }] }), "2027-03", R);
  ok(p.lines.length === 0 && runWeekly(bk({ billTo: "rentals" }), R) === 0, "PSG Rentals: own use, nothing charged");

  const mv = (id, direction, date, staff, hours, extra = {}) => ({ id, direction, date: D(date), staff, hours, finishedAt: D(date), billed: false, ...extra });
  p = planBooking(bk({ moves: [mv(1, "in", "2027-01-04", 2, 3), mv(2, "out", "2027-01-20", 2, 3), mv(3, "back", "2027-01-25", 1, 5), mv(4, "out", "2027-01-26", 2, 2, { billed: true }), mv(5, "in", "2027-01-27", 2, 2, { finishedAt: null }), mv(6, "out", "2027-02-02", 3, 6)] }), "2027-01", R);
  const staff = p.lines.filter(l => l.kind === "staff");
  ok(staff.length === 2 && staff[0].moveId === 2 && staff[0].amount === 220 && staff[1].moveId === 3 && staff[1].amount === 137.5, "loading staff from moves: minimum call of 4 hours, at £27.50");
  ok(!staff.some(l => [1, 4, 5, 6].includes(l.moveId)), "not the first check-in (unloading went on the deposit), not billed ones, unfinished ones or next month's");
  ok(planBooking(bk({ unloadStaff: 0, moves: [mv(1, "in", "2027-01-04", 2, 3)] }), "2027-01", R).lines[0]?.moveId === 1, "no unloading on the deposit invoice: the first check-in is billed in the run");

  const plans = [
    planBooking(bk(), "2027-03", R),
    planBooking(bk({ id: 2, number: "ST-27-002", spaces: [{ weeklyRate: 50, space: { code: "C02", kind: "container20" } }] }), "2027-03", R),
    planBooking(bk({ id: 3, number: "ST-27-003", client: { id: 8, name: "Another" } }), "2027-03", R),
    planBooking(bk({ id: 4, number: "ST-27-004", billTo: "tws", client: null }), "2027-03", R),
    planBooking(bk({ id: 5, number: "ST-27-005", billTo: "rentals", client: null }), "2027-03", R),
  ];
  const charges = groupCharges(plans);
  ok(charges.length === 3 && charges[0].party === "Another" && charges[1].party === "ZB Client" && charges[1].bookings.length === 2 && charges[1].net === 700 && charges[2].kind === "recharge", "one charge per client (two bookings, one invoice); TWS as a recharge last; Rentals not at all");
  ok(runCsv(charges).split("\n").length === 5 && /Recharge to TWS/.test(runCsv(charges)), "the CSV has a row per line");

  const inv = (o = {}) => ({ status: "draft", number: null, sentAt: null, dueDate: D("2027-03-01"), netAmount: 100, vatAmount: 20, paidAmount: 0, voidedAt: null, ...o });
  ok(chargeState("invoice", inv(), D("2027-02-20")) === "finance" && chargeState("invoice", inv({ status: "sent", number: "INV-1", sentAt: D("2027-02-21") }), D("2027-02-22")) === "invoiced", "a draft is with Finance; once issued it's invoiced");
  ok(chargeState("invoice", inv({ status: "sent", number: "INV-1" }), D("2027-03-02")) === "overdue" && chargeState("invoice", inv({ status: "sent", paidAmount: 120 }), D("2027-03-02")) === "paid", "past due unpaid is overdue; paid in full is paid");
  ok(chargeState("invoice", inv({ status: "void", voidedAt: D("2027-03-01") })) === "void" && chargeState("invoice", null) === "void" && chargeState("recharge", null) === "recharged", "void or deleted invoices; recharges");
  ok(iso(runDueDate("2027-03", D("2027-02-20"))) === "2027-03-01" && iso(runDueDate("2027-03", D("2027-03-05"))) === "2027-03-19", "due the 1st of the month, or in 14 days if that's gone");
  ok(defaultMonth(D("2026-12-10")) === "2026-12" && defaultMonth(D("2026-12-20")) === "2027-01", "the run defaults to this month, or next month from the 15th");
  let threw = false; try { monthBounds("2027-13"); } catch { threw = true; }
  ok(threw, "a month that isn't one is refused");
  const f = parseBooking({ billTo: "tws", depositWeeks: 8 }, false);
  ok(f.billTo === "tws" && f.depositWeeks === 0, "TWS and Rentals bookings take no deposit");

  // ── The API ─────────────────────────────────────────────────────────────
  const A = await login(admin.email);
  const memberPerms = (await db.user.findUnique({ where: { id: member.id } })).permissions;
  const made = { spaces: [], bookings: [], client: null, runs: [] };
  const invoicesOf = async () => (await db.storageCharge.findMany({ where: { runId: { in: made.runs } }, select: { invoiceId: true } })).map(c => c.invoiceId).filter(Boolean);
  try {
    made.client = await db.client.create({ data: { name: "ZB Billing Client", type: "other" } });
    for (const [code, kind] of [["ZB-1", "container40"], ["ZB-2", "container20"], ["ZB-3", "container20"]]) made.spaces.push((await db.storageSpace.create({ data: { code, kind, x: 10, y: 10 } })).id);
    const mk = async (o) => {
      const b = await db.storageBooking.create({ data: { number: `ZB-${made.bookings.length + 1}`, status: "live", startDate: D("2099-01-05"), minWeeks: 4, depositWeeks: 4, depositClearedAt: D("2099-01-01"), unloadStaff: 0, ...o.data, spaces: { create: o.spaces } } });
      made.bookings.push(b.id);
      return b;
    };
    const b1 = await mk({ data: { clientId: made.client.id }, spaces: [{ spaceId: made.spaces[0], weeklyRate: 90 }] });
    const b2 = await mk({ data: { clientId: made.client.id }, spaces: [{ spaceId: made.spaces[1], weeklyRate: 50 }] });
    const b3 = await mk({ data: { billTo: "tws", depositWeeks: 0, depositClearedAt: null }, spaces: [{ spaceId: made.spaces[2], weeklyRate: 50 }] });
    await db.storageMove.create({ data: { bookingId: b1.id, direction: "out", date: D("2099-02-10"), staff: 2, hours: 5, finishedAt: D("2099-02-10") } });

    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "storage"], allProductions: false }) } });
    const M = await login(member.email);
    let j = await json(await M("/api/storage/billing?month=2099-02"));
    const mine = c => made.bookings.some(id => c.lines.some(l => l.bookingId === id));
    const ours = (j.charges ?? []).filter(mine);
    const zb = ours.find(c => c.clientId === made.client.id), tws = ours.find(c => c.kind === "recharge");
    // Weeks 5–8 start 2 Feb … 23 Feb: 4 weeks after the 4-week deposit, both bookings; loading out 2 × 5 h
    ok(j.month === "2099-02" && zb?.net === 4 * 90 + 4 * 50 + 275 && zb.bookings.length === 2, "the run: one invoice for the client's two bookings, 4 weeks each plus loading out");
    ok(tws?.kind === "recharge" && tws.net === 8 * 50, "TWS: a recharge for every week from the start (8 × £50 at the 100% internal rate)");
    ok(j.canSend === false, "staff can look at the run but not send it");
    let r = await M("/api/storage/billing", { method: "POST", body: JSON.stringify({ month: "2099-02" }) });
    ok(r.status === 403, "only an admin or Finance can send the run");

    r = await A("/api/storage/billing", { method: "POST", body: JSON.stringify({ month: "2099-02" }) });
    j = await json(r);
    if (j.sent?.runId) made.runs.push(j.sent.runId);
    ok(r.status === 200 && j.sent?.invoices >= 1 && j.sent.recharges >= 1, "sending makes the invoices and the recharge");
    const charge = await db.storageCharge.findFirst({ where: { runId: j.sent?.runId, clientId: made.client.id }, include: { invoice: { include: { lines: { orderBy: { sortOrder: "asc" } } } }, lines: true } });
    ok(charge?.invoice?.status === "draft" && charge.invoice.type === "sales" && charge.invoice.netAmount === 835 && charge.invoice.vatAmount === 167 && charge.invoice.lines.length === 3, "a draft sales invoice in Finance: £835 + VAT, a line for each booking's weeks and the loading out");
    ok(iso(charge?.invoice?.dueDate) === "2099-02-01" && charge.invoice.clientId === made.client.id && /ZB-1/.test(charge.invoice.reference), "due the 1st of the month, to the client, referenced by its bookings");
    const rech = await db.storageCharge.findFirst({ where: { runId: j.sent?.runId, kind: "recharge" } });
    ok(rech && !rech.invoiceId, "the TWS recharge isn't an invoice");
    ok((await db.notification.count({ where: { title: "Storage billing run: February 2099" } })) > 0, "Finance hears there's a run to raise");
    j = await json(await A("/api/storage/billing?month=2099-02"));
    ok(!(j.charges ?? []).some(mine), "once sent, the same weeks and moves aren't in the run again");
    r = await A("/api/storage/billing", { method: "POST", body: JSON.stringify({ month: "2099-02" }) });
    ok(r.status === 409 || !(await json(r)).charges?.some(mine), "sending again bills nothing of ours twice");
    ok(j.runs?.some(x => x.id === made.runs[0] && x.charges.some(c => c.state === "finance")), "the last runs show each charge with Finance");

    j = await json(await M(`/api/storage/bookings/${b1.id}`));
    ok(j.charges?.length === 2 && j.charges.every(c => c.state === "finance" && c.month === "2099-02"), "the booking shows what was billed and where it is");

    // Finance issues it and it goes past due: overdue on the booking and a check in the next run
    await db.companyInvoice.update({ where: { id: charge.invoiceId }, data: { status: "sent", number: "ZB-TEST-1", sentAt: D("2099-01-20"), dueDate: D("2000-01-01") } });
    j = await json(await M(`/api/storage/bookings/${b1.id}`));
    ok(j.charges?.[0]?.state === "overdue", "past due and unpaid: the booking shows overdue");
    j = await json(await M("/api/storage/billing?month=2099-03"));
    ok(j.rows?.find(x => x.bookingId === b1.id)?.checks.includes("overdue"), "the next run flags the client as overdue");

    // A voided invoice frees its weeks to be billed again
    await db.companyInvoice.update({ where: { id: charge.invoiceId }, data: { status: "void", voidedAt: new Date() } });
    j = await json(await A("/api/storage/billing?month=2099-02"));
    ok((j.charges ?? []).find(c => c.clientId === made.client.id)?.net === 835, "void the invoice and those weeks go back in the run");

    r = await A("/api/storage/billing?month=2099-13");
    ok(r.status === 400, "a bad month is refused");
  } finally {
    const invs = await invoicesOf();
    await db.storageRun.deleteMany({ where: { id: { in: made.runs } } });
    await db.companyInvoice.deleteMany({ where: { id: { in: invs } } });
    await db.storageBooking.deleteMany({ where: { id: { in: made.bookings } } });
    await db.storageSpace.deleteMany({ where: { id: { in: made.spaces } } });
    await db.notification.deleteMany({ where: { title: "Storage billing run: February 2099" } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client.id } }).catch(() => {});
    await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } });
  }
});
