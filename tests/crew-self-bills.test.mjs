import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { selfBill, selfBillRef } from "../lib/selfBillCore.ts";
import { wordingVersion } from "../lib/crewSelfBillCore.ts";

// Replacing TeamTrack, stage 4b part 3 (7 Dec 2026): the crew self-bill run. Finance picks a pay day;
// each crew member with a current agreement gets one approved purchase invoice per paying company
// for their confirmed days up to the cut-off (at their rate: half day at 5 hours or less) and approved
// expenses; days and expenses can't be billed twice; crew see theirs in the app. Own test data
// (example.test), all removed at the end; only the test crew are billed. Sends no real email.
export default () => run("crew-self-bills", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Sums (crew by the hour: 7 Dec 2026) ─────────────────────────────────
  const rate = { hourRate: 20, minHours: 4 };
  const days = [
    { timeId: 1, pickId: 1, date: "2099-01-02", job: "Show", role: "LX", worked: { call: "08:00", end: "20:00", split: null }, rate },
    { timeId: 2, pickId: 1, date: "2099-01-01", job: "Show", role: "LX", worked: { call: "09:00", end: "11:00", split: null }, rate },
    { timeId: 3, pickId: 1, date: "2099-01-03", job: "Show", role: "Rigger", worked: { call: "09:00", end: "17:00", split: null }, rate: null },
  ];
  const exp = [{ id: 9, date: "2099-01-02", kind: "train", description: "Train home", amount: 30.456 }];
  const plain = selfBill(days, exp, false), vat = selfBill(days, exp, true);
  ok(plain.lines[0].timeId === 2 && plain.lines[0].unitPrice === 80 && plain.lines[0].description.includes("4-hour minimum") && plain.lines[1].unitPrice === 220 && plain.lines[1].description.includes("12 hrs less a 1-hr unpaid break") && plain.lines[2].expenseId === 9, "a line a day in date order (every hour at £20 less the unpaid break, the 4-hour minimum, no overtime), then expenses");
  ok(plain.noRate.length === 1 && plain.noRate[0].role === "Rigger" && plain.days === 2 && plain.expenses === 1, "a day with no hourly rate is held back");
  ok(plain.net === 330.46 && plain.vat === 0 && vat.vat === 60 && vat.total === 390.46, "VAT at 20% on the work only, when VAT-registered");
  const night = selfBill([{ ...days[0], worked: { call: "20:00", end: "02:00", split: null } }], [], false, 2.5);
  ok(night.lines[0].unitPrice === 107.5 && night.lines[0].description.includes("3 overnight hrs +£7.50"), "the overnight uplift on hours between 23:00 and 08:00");
  ok(selfBillRef("2027-01-15", 7) === "SB-27-0007", "SB-YY-NNNN");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `crew-sbr-${tag}@example.test`;
  const made = { crew: [], plans: [], users: [], suppliers: [], entities: [] };
  const before = await db.setting.findUnique({ where: { key: "crewSelfBillWording" } });
  try {
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    const text = before?.value?.trim() ? before.value : `ZZ test agreement ${tag}`;
    if (!before?.value?.trim()) await db.setting.upsert({ where: { key: "crewSelfBillWording" }, create: { key: "crewSelfBillWording", value: text }, update: { value: text } });
    const ent = await db.entity.create({ data: { name: `ZZ Sbr Co ${tag}` }, select: { id: true, name: true } });
    made.entities.push(ent.id);

    const ann = await db.crew.create({ data: { name: "ZZ Sbr Ann", discipline: "LX", worksFor: "psg", workerType: "crew", email } });
    const bob = await db.crew.create({ data: { name: "ZZ Sbr Bob", discipline: "LX", worksFor: "psg", workerType: "crew" } });
    made.crew.push(ann.id, bob.id);
    await db.crewPersonRate.create({ data: { crewId: ann.id, position: null, dayRate: 0, hourRate: 20 } });
    await db.crewPersonRate.create({ data: { crewId: bob.id, position: null, dayRate: 0, hourRate: 18 } });
    await db.crewSelfBillAgreement.create({ data: { crewId: ann.id, wording: text, wordingVersion: wordingVersion(text), signedName: "ZZ Sbr Ann Smith" } });

    const iso = n => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const d1 = iso(-9), d2 = iso(-8);
    const cell = { count: 1, call: "08:00", end: "18:00", split: null, notes: null, kit: null };
    const pc = { days: [{ id: "s1", date: d1, label: "" }, { id: "s2", date: d2, label: "" }], roles: [{ id: "sr", role: "ZZ Rig hand", type: "crew", kit: null }], cells: { "sr:s1": cell, "sr:s2": cell } };
    const plan = await db.crewPlan.create({ data: { name: "ZZ Sbr job", status: "confirmed", pmId: admin.id, entityId: ent.id, content: JSON.stringify(pc) } });
    made.plans.push(plan.id);
    const tok = n => `zzsbr${n}${Date.now()}abcdefghijklmnopq`;
    const pa = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "sr", crewId: ann.id, dayIds: JSON.stringify(["s1", "s2"]), status: "times_confirmed", toldAt: new Date(), token: tok(1) } });
    const pb = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "sr", crewId: bob.id, dayIds: JSON.stringify(["s1"]), status: "times_confirmed", toldAt: new Date(), token: tok(2) } });
    const t1 = await db.crewPickTime.create({ data: { pickId: pa.id, date: d1, call: "08:00", end: "18:00", status: "confirmed", confirmedById: admin.id, confirmedAt: new Date() } });
    await db.crewPickTime.create({ data: { pickId: pa.id, date: d2, call: "09:00", end: "13:00", status: "confirmed", confirmedById: admin.id, confirmedAt: new Date() } });
    await db.crewPickTime.create({ data: { pickId: pb.id, date: d1, call: "08:00", end: "18:00", status: "confirmed", confirmedById: admin.id, confirmedAt: new Date() } });
    const e1 = await db.crewExpense.create({ data: { crewId: ann.id, pickId: pa.id, date: new Date(`${d1}T12:00:00Z`), kind: "train", description: "ZZ Train", amount: 25.5, status: "approved" } });
    await db.crewExpense.create({ data: { crewId: ann.id, kind: "other", description: "ZZ Not approved", amount: 9, status: "submitted" } });

    // Who can
    ok((await f("/api/finance/self-bills")).status >= 400 && (await m("/api/finance/self-bills")).status === 403, "freelancers and staff without Finance can't");
    let x = await json(await a("/api/finance/self-bills"));
    ok(Array.isArray(x.payDays) && x.payDays.length >= 3 && x.payDay?.payDay && x.entities?.length > 0, "the pay days to pick from");
    ok(x.payDay.shiftsTo >= d2, "the next pay day takes these days");
    const payDay = x.payDay.payDay;
    const annP = x.people?.find(p => p.crewId === ann.id), bobP = x.people?.find(p => p.crewId === bob.id);
    ok(annP?.canBill && annP.total === 285.5 && annP.bills.length === 1 && annP.bills[0].company === ent.name && annP.bills[0].days === 2 && annP.bills[0].expenses === 1, "Ann: 10 hours less the break and 4 hours at £20, and the approved expense (not the unapproved one)");
    ok(annP?.problems.includes("No bank details yet"), "no bank details flagged");
    ok(bobP && !bobP.canBill && bobP.problems.some(p => p.startsWith("Self-billing agreement")), "Bob hasn't signed: held");
    ok((await a("/api/finance/self-bills?payDay=2027-01-05")).status === 400, "only real pay days");

    // Make them (only our test crew)
    const post = body => a("/api/finance/self-bills", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    ok((await post({ payDay, crewIds: [ann.id] })).status === 400, "needs the paying company");
    x = await json(await post({ payDay, entityId: ent.id, crewIds: [ann.id, bob.id] }));
    ok(x.madeNow?.length === 1 && x.madeNow[0].crewId === ann.id && x.madeNow[0].total === 285.5 && /^SB-\d\d-\d{4}$/.test(x.madeNow[0].reference), "one self-bill made: Ann's (Bob held)");
    const inv = await db.companyInvoice.findUnique({ where: { id: x.madeNow?.[0]?.invoiceId ?? -1 }, include: { lines: true } });
    const annNow = await db.crew.findUnique({ where: { id: ann.id } });
    if (annNow?.supplierId) made.suppliers.push(annNow.supplierId);
    ok(inv?.type === "purchase" && inv.approval === "approved" && inv.status === "received" && inv.entityId === ent.id && inv.supplierId === annNow.supplierId && inv.netAmount === 285.5 && inv.vatAmount === 0 && inv.lines.length === 3, "an approved purchase invoice to Ann's new supplier record");
    ok(inv?.issueDate?.toISOString().slice(0, 10) === payDay && inv.dueDate?.toISOString().slice(0, 10) === payDay, "dated and due on the pay day");
    ok((await db.crewPickTime.findUnique({ where: { id: t1.id } })).selfBillId === inv.id && (await db.crewExpense.findUnique({ where: { id: e1.id } })).selfBillId === inv.id, "the days and expense are marked paid on it");
    ok(!x.people.some(p => p.crewId === ann.id) && x.made?.some(b => b.id === inv?.id) && (await json(await a(`/api/finance/self-bills?payDay=${payDay}`))).made?.some(b => b.id === inv.id && b.status === "received" && !b.onRun), "listed as made, waiting for a payment run; Ann has nothing left to bill");
    x = await json(await post({ payDay, entityId: ent.id, crewIds: [ann.id] }));
    ok(x.madeNow?.length === 0 && (await db.companyInvoice.count({ where: { supplierId: annNow.supplierId } })) === 1, "running it again doesn't bill anything twice");
    const doc = await json(await a(`/api/finance/self-bills/${inv.id}`));
    ok(doc.reference === inv.reference && doc.from?.name === "ZZ Sbr Ann" && doc.from.vatNumber === null && doc.to?.name && doc.to.vatNumber && doc.lines?.length === 3 && doc.total === 285.5, "the PDF's details: from Ann (not VAT-registered) to us, with our VAT number");
    ok((await m(`/api/finance/self-bills/${inv.id}`)).status === 403, "staff without Finance can't open it");

    // Ann in the crew app
    const ai = await json(await a(`/api/crew/${ann.id}/app-invite`, { method: "POST" }));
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
    const me = path => fetch(BASE + path, { redirect: "manual", headers: { cookie: cookie() } });
    const mine = await json(await me("/api/crew-app/self-bills"));
    ok(mine.bills?.length === 1 && mine.bills[0].reference === inv.reference && mine.bills[0].total === 285.5 && !mine.bills[0].paid, "Ann sees her self-bill in the app");
    ok((await json(await me(`/api/crew-app/self-bills/${inv.id}`))).reference === inv.reference, "and can open it");
    ok((await me("/api/finance/self-bills")).status >= 300, "but not Finance's run");
    ok((await me("/crew-app/earnings")).status === 200, "the Earnings page opens");
  } finally {
    const sups = made.suppliers.length ? made.suppliers : (await db.crew.findMany({ where: { id: { in: made.crew } }, select: { supplierId: true } })).flatMap(c => (c.supplierId ? [c.supplierId] : []));
    await db.companyInvoice.deleteMany({ where: { supplierId: { in: sups }, reference: { startsWith: "SB-" } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.crewPlan.deleteMany({ where: { id: { in: made.plans } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.supplier.deleteMany({ where: { id: { in: sups } } }).catch(() => {});
    await db.entity.deleteMany({ where: { id: { in: made.entities } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
    if (!before?.value?.trim()) {
      await db.setting.deleteMany({ where: { key: "crewSelfBillWording" } }).catch(() => {});
      if (before) await db.setting.create({ data: { key: "crewSelfBillWording", value: before.value } }).catch(() => {});
    }
  }
});
