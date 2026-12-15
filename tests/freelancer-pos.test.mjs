import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { freelancerPoLines, checkAgainstPo, readFreelancerInvoice, sameLines, quotedDayUnits } from "../lib/freelancerPoCore.ts";

// Replacing TeamTrack, stage 4b part 4 (7 Dec 2026): freelancer POs. One PO per freelancer per job,
// raised when they're confirmed, changed when their days change, cancelled when they come off it; the
// freelancer sends their invoice against it in the crew app and it waits for the PM to approve.
// Own test data (example.test), all removed at the end. Sends no real email.
export default () => run("freelancer-pos", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Sums ────────────────────────────────────────────────────────────────
  const cell = (call, end) => ({ count: 1, call, end, split: null, notes: null, kit: null });
  const content = { days: [{ id: "b", date: "2099-01-02", label: "" }, { id: "a", date: "2099-01-01", label: "" }, { id: "c", date: null, label: "TBC" }], roles: [{ id: "r", role: "LX", type: "freelancer", kit: null }, { id: "s", role: "Sound", type: "freelancer", kit: null }], cells: { "r:a": cell("08:00", "18:00"), "r:b": cell("09:00", "13:00"), "r:c": cell("08:00", "18:00"), "s:a": cell("08:00", "18:00") } };
  const rate = { dayRate: 250, halfDayRate: 150, overtimeAfter: null, overtimeRate: null };
  const L = freelancerPoLines(content, [{ roleId: "r", dayIds: ["a", "b", "c"] }, { roleId: "s", dayIds: ["a"] }], role => (role === "LX" ? rate : null));
  ok(L.lines.length === 3 && L.lines[0].description.startsWith("Thu 1 Jan · LX · 08:00–18:00") && L.lines[0].unitCost === 250 && L.lines[2].unitCost === 150, "a line a day in date order (days with no date left off), half day at 5 hours or less");
  ok(L.lines[1].description.includes("Sound") && L.lines[1].unitCost === 0 && L.noRate.length === 1 && L.total === 400, "no rate: on at £0 and listed");
  ok(sameLines(L.lines, L.lines.map(l => ({ ...l }))) && !sameLines(L.lines, L.lines.slice(1)), "same lines");
  ok(checkAgainstPo(300, 400, 0).ok && checkAgainstPo(300, 400, 200).over === 100 && checkAgainstPo(200.4, 400, 200).ok, "an invoice is checked against what's left (50p leeway)");
  // As quoted (11 Dec 2026): a crew job's "× days" on the quote decides the pay, not the hours
  const Q = freelancerPoLines(content, [{ roleId: "r", dayIds: ["a", "b"] }], () => rate, (role, date) => (date === "2099-01-01" ? 1.5 : date === "2099-01-02" ? 0.5 : null));
  ok(Q.lines[0].unitCost === 400 && Q.lines[0].description.endsWith("day and a half (as quoted)") && Q.lines[1].unitCost === 150 && Q.lines[1].description.endsWith("half day (as quoted)"), "a crew job's quoted × days: 1.5 is a day and a half, 0.5 a half day, whatever the hours");
  ok(freelancerPoLines(content, [{ roleId: "r", dayIds: ["a"] }], () => rate, () => null).lines[0].unitCost === 250, "…and with nothing quoted, the hours rule as before");
  // 15 Dec 2026: every day of a quoted crew line counts, not only its first; no × days set is a day
  const U = quotedDayUnits([{ crewRole: "Production Carpenter", first: "2099-01-11", crewDays: 2, crewDayUnits: null }, { crewRole: "LX", first: "2099-01-11", crewDays: 2.5, crewDayUnits: 1.5 }]);
  ok(U("production carpenter", "2099-01-11") === 1 && U("Production Carpenter", "2099-01-12") === 1 && U("Production Carpenter", "2099-01-13") === null, "a 2-day quoted line is a day on each of its days, nothing after");
  ok(U("LX", "2099-01-12") === 1.5 && U("LX", "2099-01-13") === 0.75, "× days on every day of the line, the half last");
  const Long = freelancerPoLines({ ...content, cells: { ...content.cells, "r:b": cell("08:00", "22:00") } }, [{ roleId: "r", dayIds: ["b"] }], () => rate, () => 1);
  ok(Long.lines[0].unitCost === 250 && Long.lines[0].description.endsWith("· day (as quoted)"), "a 14-hour day quoted as a day is paid a day");
  ok("error" in readFreelancerInvoice({ reference: "", net: "10", issueDate: "2027-01-01" }) && "error" in readFreelancerInvoice({ reference: "A1", net: "100", vat: "30", issueDate: "2027-01-01" }) && readFreelancerInvoice({ reference: "A1", net: "£1,000", vat: "200", issueDate: "2027-01-01" }).data?.net === 1000, "the invoice form");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `fl-po-${tag}@example.test`;
  const made = { crew: [], plans: [], users: [], suppliers: [], entities: [] };
  try {
    const a = await login(admin.email), m = await login(member.email);
    const ent = await db.entity.create({ data: { name: `ZZ Flpo Co ${tag}` }, select: { id: true } });
    made.entities.push(ent.id);
    const fran = await db.crew.create({ data: { name: "ZZ Flpo Fran", discipline: "LX", worksFor: "psg", workerType: "freelancer", email } });
    const cal = await db.crew.create({ data: { name: "ZZ Flpo Cal", discipline: "LX", worksFor: "psg", workerType: "crew" } });
    made.crew.push(fran.id, cal.id);
    await db.crewPersonRate.create({ data: { crewId: fran.id, position: null, dayRate: 250, halfDayRate: 150 } });
    const iso = n => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const pc = { days: [{ id: "d1", date: iso(10), label: "" }, { id: "d2", date: iso(11), label: "" }, { id: "d3", date: iso(12), label: "" }], roles: [{ id: "rl", role: "ZZ Flpo hand", type: "freelancer", kit: null }], cells: { "rl:d1": cell("08:00", "18:00"), "rl:d2": cell("08:00", "18:00"), "rl:d3": cell("09:00", "13:00") } };
    const plan = await db.crewPlan.create({ data: { name: "ZZ Flpo job", status: "confirmed", pmId: admin.id, entityId: ent.id, content: JSON.stringify(pc) } });
    made.plans.push(plan.id);
    const tok = n => `zzflpo${n}${Date.now()}abcdefghijklmnopq`;
    const kf = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "rl", crewId: fran.id, dayIds: JSON.stringify(["d1", "d2"]), status: "pencil", token: tok(1) } });
    const kc = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "rl", crewId: cal.id, dayIds: JSON.stringify(["d1"]), status: "pencil", token: tok(2) } });
    const put = (k, body) => a(`/api/crew/plans/${plan.id}/people/${k.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const posOf = () => db.purchaseOrder.findMany({ where: { crewPlanId: plan.id }, include: { lines: { orderBy: { sortOrder: "asc" } } } });

    ok((await posOf()).length === 0, "pencilled: no PO yet");
    await put(kf, { status: "confirmed" });
    await put(kc, { status: "confirmed" });
    let pos = await posOf();
    const franNow = await db.crew.findUnique({ where: { id: fran.id } });
    if (franNow?.supplierId) made.suppliers.push(franNow.supplierId);
    ok(pos.length === 1 && pos[0].crewId === fran.id && /^PO-\d{4}-/.test(pos[0].number) && pos[0].status === "awaiting_approval", "confirmed: one PO for the freelancer (not the crew member), waiting for Finance (8 Dec 2026)");
    ok(pos[0].lines.length === 2 && pos[0].lines.every(l => l.unitCost === 250) && pos[0].entityId === ent.id && pos[0].supplierId === franNow.supplierId && pos[0].raisedById === admin.id, "a line a day at their rate, for the job's company, raised by the PM, to their supplier record");
    const poId = pos[0].id;
    await put(kf, { dayIds: ["d1", "d2", "d3"] });
    pos = await posOf();
    ok(pos.length === 1 && pos[0].id === poId && pos[0].lines.length === 3 && pos[0].lines[2].unitCost === 150, "their days change: the same PO, now with the half day");
    await put(kf, { status: "released" });
    ok((await db.purchaseOrder.findUnique({ where: { id: poId } })).status === "cancelled", "released: the PO is cancelled");
    await put(kf, { status: "confirmed" });
    ok((await db.purchaseOrder.findUnique({ where: { id: poId } })).status === "awaiting_approval" && (await posOf()).length === 1, "confirmed again: the same PO back, waiting for Finance");
    // Cancelled by hand (11 Dec 2026): stays cancelled when the booking changes, until it's brought back
    const patch = body => a(`/api/purchase-orders/${poId}`, { method: "PATCH", body: JSON.stringify(body) });
    let rc = await patch({ action: "cancel" });
    let row = await db.purchaseOrder.findUnique({ where: { id: poId } });
    ok(rc.ok && row.status === "cancelled" && !!row.cancelledByHandAt, "a crew PO can be cancelled by hand");
    await put(kf, { dayIds: ["d1", "d2"] });
    ok((await db.purchaseOrder.findUnique({ where: { id: poId } })).status === "cancelled", "…and the booking changing doesn't bring it back");
    const list = await json(await a("/api/finance/purchase-orders?side=psg"));
    const inList = list.pos?.find(x => x.id === poId);
    ok(inList?.crewCancelled === true && inList.pdf?.number === row.number && inList.pdf.forLabel === "Crew booking: ZZ Flpo job" && inList.pdfCompany?.name?.startsWith("ZZ Flpo Co"), "Finance's list: marked cancelled by hand, with what the PDF needs");
    rc = await patch({ action: "reopen" });
    row = await db.purchaseOrder.findUnique({ where: { id: poId }, include: { lines: true } });
    ok(rc.ok && row.status === "awaiting_approval" && !row.cancelledByHandAt && row.lines.length === 2, "Bring it back: worked out again from the booking, waiting for Finance");
    await put(kf, { dayIds: ["d1", "d2", "d3"] });
    // Finance approves it: now Fran can invoice against it
    const ap = await a(`/api/purchase-orders/${poId}`, { method: "PATCH", body: JSON.stringify({ action: "approve" }) });
    ok(ap.ok && (await db.purchaseOrder.findUnique({ where: { id: poId } })).status === "approved", "Finance approves it");

    // Fran in the crew app
    const ai = await json(await a(`/api/crew/${fran.id}/app-invite`, { method: "POST" }));
    const token = ai.link?.split("/").pop();
    const info = await json(await anon(`/api/invites/${token}`));
    const pw = crypto.randomBytes(9).toString("hex");
    await anon(`/api/invites/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw, acceptTerms: true, termsVersion: info.terms?.version }) });
    const u = await db.user.findUnique({ where: { email } });
    if (u) made.users.push(u.id);
    const jar = new Map();
    const keep = res => { for (const ck of res.headers.getSetCookie()) { const [kv] = ck.split(";"); const [k, ...v] = kv.split("="); jar.set(k, v.join("=")); } };
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    let r = await fetch(`${BASE}/api/auth/csrf`); keep(r);
    const { csrfToken } = await r.json();
    r = await fetch(`${BASE}/api/auth/callback/credentials`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() }, body: new URLSearchParams({ csrfToken, email, password: pw, callbackUrl: BASE }) });
    keep(r);
    const me = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: cookie() } });
    const send = fields => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.set(k, v); return me("/api/crew-app/pos", { method: "POST", body: fd }); };
    const pdf = () => new File([new Uint8Array([37, 80, 68, 70, 45, 49])], "inv.pdf", { type: "application/pdf" });

    let x = await json(await me("/api/crew-app/pos"));
    ok(x.pos?.length === 1 && x.pos[0].number === pos[0].number && x.pos[0].total === 650 && x.pos[0].left === 650 && x.pos[0].job === "ZZ Flpo job", "Fran sees her PO: £650 for three days");
    ok((await send({ poId: String(poId), reference: "F-1", net: "650", issueDate: iso(0) })).status === 400, "needs the invoice file");
    ok((await send({ poId: "999999", reference: "F-1", net: "650", issueDate: iso(0), file: pdf() })).status === 404, "only her own POs");
    r = await send({ poId: String(poId), reference: "F-1", net: "650", vat: "130", issueDate: iso(0), file: pdf() });
    x = await json(r);
    ok(r.status === 201 && x.check?.ok && x.pos[0].invoices[0].state === "sent" && x.pos[0].left === 0, "she sends her invoice: within the PO, now waiting");
    const bill = await db.companyInvoice.findFirst({ where: { purchaseOrderId: poId } });
    ok(bill?.type === "purchase" && bill.approval === "waiting" && bill.approverId === admin.id && bill.netAmount === 650 && bill.vatAmount === 130 && bill.supplierId === franNow.supplierId && bill.entityId === ent.id && !!bill.fileName, "a purchase invoice for the PM to approve, with her file");
    ok((await send({ poId: String(poId), reference: "F-1", net: "10", issueDate: iso(0), file: pdf() })).status === 409, "the same invoice number twice: no");
    x = await json(await send({ poId: String(poId), reference: "F-2", net: "40", issueDate: iso(0), file: pdf() }));
    ok(x.check && !x.check.ok && x.check.over === 40 && (await db.companyInvoice.findFirst({ where: { purchaseOrderId: poId, reference: "F-2" } }))?.notes?.includes("MORE than is left"), "more than the PO: sent, but flagged for the PM");

    ok((await a(`/api/purchase-orders/${poId}`, { method: "PATCH", body: JSON.stringify({ action: "cancel" }) })).status === 400 && (await db.purchaseOrder.findUnique({ where: { id: poId } })).status !== "cancelled", "once they've invoiced against it, it can't be cancelled");
    // Days change after invoicing: the PO stays; the PM is told
    await put(kf, { dayIds: ["d1"] });
    ok((await db.purchaseOrder.findUnique({ where: { id: poId }, include: { lines: true } })).lines.length === 3 && !!(await db.notification.findFirst({ where: { userId: admin.id, title: { contains: "ZZ Flpo Fran's days on ZZ Flpo job changed after they invoiced" } } })), "changed after invoicing: the PO stays and the PM is told");
    ok((await m("/api/crew-app/pos")).status >= 300, "the crew app's POs are for freelancer logins");
  } finally {
    const sups = (await db.crew.findMany({ where: { id: { in: made.crew } }, select: { supplierId: true } })).flatMap(c => (c.supplierId ? [c.supplierId] : []));
    const pos = await db.purchaseOrder.findMany({ where: { crewPlanId: { in: made.plans } }, select: { id: true } });
    await db.jobCost.deleteMany({ where: { description: { contains: "ZZ Flpo" } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { purchaseOrderId: { in: pos.map(p => p.id) } } }).catch(() => {});
    await db.purchaseOrder.deleteMany({ where: { id: { in: pos.map(p => p.id) } } }).catch(() => {});
    await db.notification.deleteMany({ where: { OR: [{ userId: { in: made.users } }, { title: { contains: "ZZ Flpo" } }] } }).catch(() => {});
    await db.crewPlan.deleteMany({ where: { id: { in: made.plans } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.supplier.deleteMany({ where: { id: { in: [...new Set([...sups, ...made.suppliers])] } } }).catch(() => {});
    await db.entity.deleteMany({ where: { id: { in: made.entities } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
