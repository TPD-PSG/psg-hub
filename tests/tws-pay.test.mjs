import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { payLines, rateProblem, readBasis, readConfirmedDays, readInvoiceAsk, basisLabel } from "../lib/twsPayCore.ts";

// Replacing TeamTrack, TWS stage part d (7 Dec 2026): paying TWS freelancers. Day rate × days worked or
// week rate per full week (set per booking), days confirmed weekly, a TWS PO per booking, and their
// invoice made from confirmed days. Own test data (example.test), removed at the end.
export default () => run("tws-pay", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── Rules ───────────────────────────────────────────────────────────────
  const r = { dayRate: 200, weekRate: 900 };
  const weeks = [{ monday: "2026-12-07", days: 5, workDays: 5 }, { monday: "2026-12-21", days: 4, workDays: 4 }, { monday: "2026-12-28", days: 2, workDays: 3 }];
  let p = payLines(weeks, "day", r);
  ok(p.total === 2200 && p.lines.length === 3 && p.lines[0].description === "w/c 7 Dec: 5 days", "day rate × days worked");
  p = payLines(weeks, "week", r);
  ok(p.total === 900 + 900 + 400 && p.lines[1].description === "w/c 21 Dec: full week" && p.lines[2].description.includes("part week"), "week rate per full week (a bank holiday week of 4 is still full); a part week at the day rate");
  ok(payLines([{ monday: "2026-12-28", days: 2, workDays: 3 }], "week", { dayRate: null, weekRate: 900 }).total === 600, "no day rate: a part week is a share of the week rate");
  ok(payLines(weeks, "week", { dayRate: 200, weekRate: null }).problem?.includes("week rate") && rateProblem("day", { dayRate: 0, weekRate: 900 })?.includes("day rate"), "a missing rate is said, not guessed");
  ok(payLines([{ monday: "2026-12-07", days: 0, workDays: 5 }], "day", r).lines.length === 0, "weeks with no days worked aren't paid");
  ok(readBasis("week") === "week" && readBasis("month") === null && basisLabel("day").startsWith("Day rate"), "pay basis is day or week");
  ok(readConfirmedDays("4.5") === 4.5 && readConfirmedDays(3.3) === 3.5 && readConfirmedDays(8) === null && readConfirmedDays("") === null, "confirmed days are 0 to 7, in half days");
  ok("error" in readInvoiceAsk({}) && readInvoiceAsk({ reference: " INV-12 ", vat: true }).data?.reference === "INV-12", "their invoice needs their own number");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(3).toString("hex");
  const email = `tws-pay-ann-${tag}@example.test`;
  const made = { entity: null, crew: [], users: [], jobs: [], suppliers: [] };
  try {
    made.entity = await db.entity.create({ data: { name: `ZZ Pay ${tag}`, slug: `zz-pay-${tag}`, hasSpace: true } });
    const slug = made.entity.slug, E = made.entity.id;
    const a = await login(admin.email), m = await login(member.email);
    const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "Content-Type": "application/json" } });

    let r = await send(a, `/api/spaces/${slug}/staff`, "POST", { name: `ZZ Pay Ann ${tag}`, email, primaryDiscipline: "carpentry" });
    let d = await json(r);
    const annP = d.profile, token = d.invite?.link?.split("/").pop();
    const info = await json(await anon(`/api/invites/${token}`));
    const pw = crypto.randomBytes(9).toString("hex");
    await anon(`/api/invites/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw, acceptTerms: true, termsVersion: info.terms?.version }) });
    const annU = await db.user.findUnique({ where: { email } });
    if (annU) made.users.push(annU.id);
    await db.staffProfile.update({ where: { id: annP.id }, data: { dayRate: 200, weekRate: 900 } });
    const jar = new Map();
    const keep = res => { for (const ck of res.headers.getSetCookie()) { const [kv] = ck.split(";"); const [k, ...v] = kv.split("="); jar.set(k, v.join("=")); } };
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    r = await fetch(`${BASE}/api/auth/csrf`); keep(r);
    const { csrfToken } = await r.json();
    r = await fetch(`${BASE}/api/auth/callback/credentials`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() }, body: new URLSearchParams({ csrfToken, email, password: pw, callbackUrl: BASE }) });
    keep(r);
    const ann = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: cookie(), "Content-Type": "application/json" } });

    // A finished build: Ann on carpentry 2 to 13 Nov 2026 (two full weeks); the member leads carpentry
    const job = await db.job.create({ data: { number: `J-2026-P${tag}`, title: "Pay flats", jobType: "workshop", entityId: E, stage: "build" } });
    made.jobs.push(job.id);
    const lead = await db.staffProfile.create({ data: { entityId: E, name: `ZZ Pay Lead ${tag}`, email: member.email.toLowerCase(), primaryDiscipline: "carpentry" } });
    await db.buildStaff.create({ data: { jobId: job.id, profileId: lead.id, department: "carpentry", head: true, status: "booked", startDate: new Date("2026-11-02"), endDate: new Date("2026-11-13") } });
    const bk = await db.buildStaff.create({ data: { jobId: job.id, profileId: annP.id, department: "carpentry", status: "contacted", startDate: new Date("2026-11-02"), endDate: new Date("2026-11-13") } });
    ok((await send(m, `/api/build-staff/${bk.id}/offer`, "POST")).status === 200, "the offer goes out");
    const crew = await db.crew.findFirst({ where: { email } });
    if (crew) made.crew.push(crew.id);
    ok(!(await db.purchaseOrder.findUnique({ where: { buildStaffId: bk.id } })), "no PO while nothing's accepted");
    r = await ann(`/api/crew-app/workshop/${bk.id}`, { method: "POST", body: JSON.stringify({ weeks: { "2026-11-02": "accept", "2026-11-09": "accept" } }) });
    let po = await db.purchaseOrder.findUnique({ where: { buildStaffId: bk.id }, include: { lines: true } });
    const poTotal = p => p.lines.reduce((s, l) => s + l.quantity * l.unitCost, 0);
    ok(r.status === 200 && po?.entityId === E && po.jobId === job.id && po.status === "approved" && poTotal(po) === 2000 && po.raisedById === member.id, "accepting raises a TWS PO from the weeks taken: 10 days × £200, for TWS and the build");
    if (crew) { const c = await db.crew.findUnique({ where: { id: crew.id } }); if (c?.supplierId) made.suppliers.push(c.supplierId); }

    // Pay basis: workshop managers only
    ok((await send(m, `/api/build-staff/${bk.id}/pay`, "PUT", { basis: "week" })).status === 403, "only workshop managers set how someone's paid");
    r = await send(a, `/api/build-staff/${bk.id}/pay`, "PUT", { basis: "week" });
    po = await db.purchaseOrder.findUnique({ where: { buildStaffId: bk.id }, include: { lines: true } });
    d = await json(r);
    ok(r.status === 200 && poTotal(po) === 1800 && po.lines.length === 2 && d.bookings.find(b => b.id === bk.id)?.po === po.number, "on a week rate the PO is two full weeks at £900");

    // Days worked, confirmed weekly
    const free = await login(users[0].email);
    ok((await send(free, `/api/build-staff/${bk.id}/weeks`, "PUT", { monday: "2026-11-02", days: 5 })).status === 403, "not just anyone confirms days");
    ok((await send(m, `/api/build-staff/${bk.id}/weeks`, "PUT", { monday: "2026-11-02", days: 9 })).status === 400, "days are 0 to 7");
    r = await send(m, `/api/build-staff/${bk.id}/weeks`, "PUT", { monday: "2026-11-02", days: 5 });
    ok(r.status === 200, "the build lead confirms a week");
    ok((await send(a, `/api/build-staff/${bk.id}/weeks`, "PUT", { monday: "2026-11-09", days: 3 })).status === 200, "…or a workshop manager");
    ok((await send(a, `/api/build-staff/${bk.id}/weeks`, "PUT", { monday: "2026-11-16", days: 3 })).status === 404, "only weeks on the booking");

    // Earnings › TWS and Make invoice
    d = await json(await ann("/api/crew-app/tws-pay"));
    const mine = d.bookings?.[0];
    ok(mine?.company === "TWS" && mine.ready.net === 1500 && mine.ready.lines.length === 2 && mine.weeks[0].confirmedBy && mine.po?.number === po.number, "her TWS earnings: one full week (£900) and a part week of 3 days (£600) ready to invoice");
    ok((await ann(`/api/crew-app/tws-pay/${bk.id}`, { method: "POST", body: JSON.stringify({}) })).status === 400, "her invoice needs her own number");
    r = await ann(`/api/crew-app/tws-pay/${bk.id}`, { method: "POST", body: JSON.stringify({ reference: `ANN-${tag}`, vat: true }) });
    d = await json(r);
    const inv = await db.companyInvoice.findFirst({ where: { reference: `ANN-${tag}` } });
    ok(r.status === 200 && inv?.netAmount === 1500 && inv.vatAmount === 300 && inv.entityId === E && inv.purchaseOrderId === po.id && inv.approval === "waiting" && inv.approverId === member.id, "Make invoice: £1,500 + VAT to TWS against her TWS PO, waiting for approval");
    ok(d.bookings?.[0]?.weeks.every(w => w.state === "invoiced") && d.bookings[0].ready.weeks === 0, "those weeks are now invoiced");
    ok((await ann(`/api/crew-app/tws-pay/${bk.id}`, { method: "POST", body: JSON.stringify({ reference: `ANN2-${tag}` }) })).status === 400, "nothing left to invoice");
    ok((await send(a, `/api/build-staff/${bk.id}/weeks`, "PUT", { monday: "2026-11-09", days: 4 })).status === 409, "an invoiced week can't be changed");

    // The TWS invoices screen
    d = await json(await m(`/api/spaces/${slug}/tws-invoices`));
    const row = d.invoices?.find(i => i.id === inv?.id);
    ok(row?.ok && row.po?.number === po.number && row.days === 8 && d.canAct === false, "the invoice is listed, checked against her PO and confirmed days");
    ok((await send(m, `/api/spaces/${slug}/tws-invoices`, "POST", { id: inv.id, action: "approve" })).status === 403, "only workshop managers approve");
    r = await send(a, `/api/spaces/${slug}/tws-invoices`, "POST", { id: inv.id, action: "approve" });
    ok(r.status === 200 && (await db.companyInvoice.findUnique({ where: { id: inv.id } })).approval === "approved", "a workshop manager approves it: Finance pays it from there");

    // An invoice with no PO goes back
    const loose = await db.companyInvoice.create({ data: { type: "purchase", reference: `LOOSE-${tag}`, description: "Emailed in", party: `ZZ Pay Ann ${tag}`, supplierId: made.suppliers[0], entityId: E, netAmount: 400, vatAmount: 0, issueDate: new Date(), status: "received", approval: "waiting" } });
    d = await json(await a(`/api/spaces/${slug}/tws-invoices`));
    ok(d.invoices?.find(i => i.id === loose.id)?.checks.join().includes("No TWS PO"), "an invoice from a TWS freelancer with no PO is flagged");
    ok((await send(a, `/api/spaces/${slug}/tws-invoices`, "POST", { id: loose.id, action: "approve" })).status === 400, "it can't be approved");
    ok((await send(a, `/api/spaces/${slug}/tws-invoices`, "POST", { id: loose.id, action: "send_back" })).status === 400, "sending back needs a reason");
    r = await send(a, `/api/spaces/${slug}/tws-invoices`, "POST", { id: loose.id, action: "send_back", note: `No TWS PO ${tag}` });
    ok(r.status === 200 && (await db.companyInvoice.findUnique({ where: { id: loose.id } })).status === "void" && (await db.notification.count({ where: { userId: annU.id, body: { contains: tag } } })) === 1, "sent back: off the list, and she's told why");
    ok((await json(await ann("/api/crew-app/tws-pay"))).bookings?.[0]?.invoices?.[0]?.state === "approved", "her app shows her invoice approved");
  } finally {
    if (made.entity) {
      await db.companyInvoice.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
      await db.purchaseOrder.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
    }
    if (made.jobs.length) await db.job.deleteMany({ where: { id: { in: made.jobs } } }).catch(() => {});
    await db.notification.deleteMany({ where: { OR: [{ title: { contains: tag } }, { body: { contains: tag } }] } }).catch(() => {});
    if (made.entity) {
      await db.staffProfile.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
      await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    }
    await db.crew.deleteMany({ where: { OR: [{ id: { in: made.crew } }, { email: { contains: `-${tag}@example.test` } }] } }).catch(() => {});
    if (made.suppliers.length) await db.supplier.deleteMany({ where: { id: { in: made.suppliers } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email: { contains: `-${tag}@example.test` } } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
