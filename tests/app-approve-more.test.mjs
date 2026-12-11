import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { canCountersign } from "../mobile/src/lib/hs.ts";

// PSG Hub phone app, stage 7j (11 Dec 2026): more on the Approve tab. Recruitment jobs and offers for a
// company's named approvers, staffing costers sent to you to sign off, and H&S sign-offs waiting on you (risk
// assessments countersigned on the phone; packs, method statements and CPPs listed for the Hub). Each list only
// shows what you could act on, and each decision goes through the Hub's own route with its own checks.
// The website's own tests (recruitment-*, staffing-costers, hs-*) cover the rules in depth.
// Own test data (example.test, "ZZ AM"), removed. Jobs are approved "internal" so no careers site is pinged.
export default () => run("app-approve-more", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  // A 1×1 white PNG: the shape of a saved signature
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";

  // ── Rules (the app's own helper) ────────────────────────────────────────
  const bands = { lowMax: 6, mediumMax: 12, highMax: 16 };
  const hz = (l, s, rl, rs) => ({ hazard: "x", effects: "x", likelihood: l, severity: s, controls: "x", furtherAction: null, revisedLikelihood: rl, revisedSeverity: rs, actionOwner: null });
  const view = (over = {}, me = {}) => ({ ra: { id: 1, ref: "R", title: "T", status: "draft", location: null, description: null, reviewDue: null, company: { name: "C" }, hazards: [hz(3, 4, 1, 4)], assessedName: "Pat", assessedAt: "2026-12-11", counterName: null, counterAt: null, assessedById: 2, ...over }, bands, me: { id: 1, name: "Dee", admin: false, edit: true, reader: null, ...me } });
  ok(canCountersign(view()).ok, "an H&S lead can countersign an assessor's signed draft");
  ok(!canCountersign(view({}, { id: 2 })).ok, "but not one they assessed themselves");
  ok(!canCountersign(view({ assessedAt: null })).ok && !canCountersign(view({ status: "current", counterAt: "2026-12-11" })).ok, "not before the assessor signs, nor once it's countersigned");
  ok(!canCountersign(view({}, { edit: false })).ok, "only people who edit H&S for the company");
  const high = view({ hazards: [hz(4, 5, 4, 4)] });
  ok(canCountersign(high).high && !canCountersign(high).ok && canCountersign(view({ hazards: [hz(4, 5, 4, 4)] }, { admin: true })).ok, "still HIGH after controls: only a director");

  const tag = crypto.randomBytes(4).toString("hex");
  const sto = await db.hsCompany.findUnique({ where: { code: "STO" } });
  const made = { users: [], company: null, prod: null, ras: [] };
  try {
    const dee = await db.user.create({ data: { email: `app-am-dee-${tag}@example.test`, name: `ZZ AM Dee ${tag}`, role: "admin", passwordHash: "x" } });
    const pat = await db.user.create({ data: { email: `app-am-pat-${tag}@example.test`, name: `ZZ AM Pat ${tag}`, role: "member", passwordHash: "x" } });
    made.users.push(dee.id, pat.id);
    const future = new Date(Date.now() + 30 * 86400e3);

    // Recruitment: a company of our own with Dee as its approver, two jobs and an offer waiting
    const co = await db.recCompany.create({ data: { code: `ZZ${tag}`, name: `ZZ AM Company ${tag}`, approverIds: JSON.stringify([dee.id]), sortOrder: 99 } });
    made.company = co.id;
    const job = (t) => db.recJob.create({ data: { companyId: co.id, slug: `zz-am-${t}-${tag}`, title: `ZZ AM ${t} ${tag}`, salary: "£30,000", closingDate: future, advert: "ZZ AM advert", approval: "pending", askedById: pat.id, askedAt: new Date() } });
    const j1 = await job("Rigger"), j2 = await job("Driver");
    const app = await db.recApplicant.create({ data: { jobId: j1.id, name: `ZZ AM Sam ${tag}`, email: `app-am-sam-${tag}@example.test`, stage: "culture_fit" } });
    const offer = await db.recOffer.create({ data: { applicantId: app.id, status: "pending", jobTitle: "Rigger", salary: "£31,000", startDate: future, probation: "3 months", letter: "ZZ", contract: "ZZ", code: crypto.randomBytes(12).toString("hex"), askedById: pat.id, askedAt: new Date() } });

    // A staffing coster sent to Dee at PSG
    const prod = await db.production.create({ data: { name: `ZZ AM Show ${tag}`, type: "play", status: "planning", productionManager: "ZZ PM", startDate: future } });
    made.prod = prod.id;
    const content = JSON.stringify({ days: [{ id: "d1", label: "Get-in", date: "2099-03-02" }, { id: "d2", label: "Fit-up", date: "2099-03-03" }], departments: [{ id: "lx", name: "Lighting", code: null }], rows: [{ id: "r1", deptId: "lx", position: "LX tech", crewId: null, name: null, rate: 250, days: { d1: 1, d2: 1 } }], notes: null });
    const coster = await db.staffingCoster.create({ data: { productionId: prod.id, name: `ZZ AM Get-in ${tag}`, content, sentContent: content, status: "sent", route: "psg", approverId: dee.id, sentAt: new Date(), createdById: pat.id } });

    // Risk assessments signed by Pat, waiting to be countersigned: one fine, one still HIGH after controls
    const affected = JSON.stringify({ employees: true, contractors: true, public: false, visitors: false, pregnant: false, young: false });
    const ra = (t, rl, rs) => db.hsRiskAssessment.create({ data: {
      companyId: sto.id, ref: `ZZ AM ${t} ${tag}`, title: `ZZ AM ${t} ${tag}`, status: "draft", location: "Cockshute yard", description: "ZZ AM moving containers", affected,
      assessedById: pat.id, assessedName: pat.name, assessedPosition: "PM", assessedSignature: PNG, assessedAt: new Date(),
      hazards: { create: [{ sortOrder: 1, hazard: "ZZ AM toppling", effects: "Crush injury", likelihood: 3, severity: 4, controls: "Twist-locks", revisedLikelihood: rl, revisedSeverity: rs }] },
    } });
    const raOk = await ra("Stacking", 1, 4), raHigh = await ra("Lifting", 4, 4);
    made.ras.push(raOk.id, raHigh.id);

    // Both sign in on a phone
    const phone = async (u, code) => {
      await db.appSignInCode.create({ data: { email: u.email, codeHash: sha(`${u.email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email: u.email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body) => fetch(BASE + path, { method: body ? "POST" : "GET", redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const d = await phone(dee, "513204"), p = await phone(pat, "720915");

    // ── What each sees ──
    let a = await json(await d("/api/staff-app/approve"));
    ok(a.can?.recruitment && a.jobs?.some(x => x.id === j1.id && x.askedBy === pat.name && x.salary === "£30,000") && a.jobs.some(x => x.id === j2.id), "Dee (the company's approver) sees both jobs waiting");
    ok(a.offers?.some(x => x.id === offer.id && x.applicantId === app.id && x.salary === "£31,000" && x.probation === "3 months"), "and the offer, with its salary and probation");
    const c = a.costers?.find(x => x.id === coster.id);
    ok(a.can.costers && c?.total === 500 && c.days === 2 && c.departments?.[0]?.name === "Lighting" && c.from === "2099-03-02" && c.to === "2099-03-03", "the coster sent to Dee, totalled (2 days × £250 = £500)");
    ok(a.hs?.some(x => x.key === `ra${raOk.id}` && x.step === "countersign" && !x.high) && a.hs.some(x => x.key === `ra${raHigh.id}` && x.high), "both risk assessments to countersign, the HIGH one flagged (Dee's a director)");
    const pa = await json(await p("/api/staff-app/approve"));
    ok(!pa.can?.recruitment && !(pa.jobs ?? []).length && !(pa.offers ?? []).length && !(pa.costers ?? []).some(x => x.id === coster.id), "Pat (who asked) sees no jobs, offers or costers to approve");
    ok(!(pa.hs ?? []).some(x => x.key === `ra${raOk.id}` || x.key === `ra${raHigh.id}`), "nor their own risk assessments to countersign");
    const t = await json(await d("/api/staff-app/today"));
    ok(t.needs?.some(n => n.kind === "recruitment" && n.count >= 3 && n.to === "/approve?tab=recruitment") && t.needs.some(n => n.kind === "costers") && t.needs.some(n => n.kind === "hs" && n.to === "/approve?tab=hs"), "Today shows jobs and offers, costers and H&S sign-offs waiting");

    // ── Recruitment decisions, through the Hub's own routes ──
    ok((await p(`/api/recruitment/jobs/${j1.id}/approval`, { action: "approve", postAs: "internal" })).status === 403, "Pat can't approve a job");
    ok((await d(`/api/recruitment/jobs/${j1.id}/approval`, { action: "send_back" })).status === 400, "sending a job back needs a note");
    ok((await d(`/api/recruitment/jobs/${j1.id}/approval`, { action: "approve", postAs: "internal" })).status === 200 && (await db.recJob.findUnique({ where: { id: j1.id } })).approval === "approved", "Dee approves a job (posted inside the Hub)");
    ok((await d(`/api/recruitment/jobs/${j2.id}/approval`, { action: "send_back", note: "ZZ AM salary?" })).status === 200 && (await db.recJob.findUnique({ where: { id: j2.id } })).approval === "sent_back", "and sends the other back with a note");
    ok((await d(`/api/recruitment/applicants/${app.id}/offer`, { action: "approve", offerId: offer.id })).status === 200 && (await db.recOffer.findUnique({ where: { id: offer.id } })).status === "approved", "Dee approves the offer (not sent: that's the next step)");

    // ── The coster ──
    ok((await d(`/api/costers/${coster.id}/decide`, { decision: "changes" })).status === 400, "asking for changes needs a note");
    ok((await p(`/api/costers/${coster.id}/decide`, { decision: "approve" })).status === 403, "only the person asked can sign it off");
    ok((await d(`/api/costers/${coster.id}/decide`, { decision: "changes", note: "ZZ AM one more LX" })).status === 200 && (await db.staffingCoster.findUnique({ where: { id: coster.id } })).status === "changes", "Dee asks for changes");

    // ── Countersigning a risk assessment from the phone ──
    const rv = await json(await d(`/api/hs/ras/${raOk.id}`));
    ok(rv.ra?.assessedById === pat.id && rv.me?.edit === true && rv.me?.id === dee.id && canCountersign(rv).ok, "the phone's risk assessment view knows Dee can countersign it");
    ok((await d(`/api/hs/ras/${raOk.id}/sign`, { as: "countersign", signature: PNG })).status === 400, "countersigning needs a position");
    ok((await p(`/api/hs/ras/${raOk.id}/sign`, { as: "countersign", signature: PNG, position: "PM" })).status !== 200, "the assessor can't countersign their own");
    const s = await d(`/api/hs/ras/${raOk.id}/sign`, { as: "countersign", signature: PNG, position: "Director" });
    const done = await db.hsRiskAssessment.findUnique({ where: { id: raOk.id } });
    ok(s.status === 200 && done.status === "current" && done.counterById === dee.id && done.counterPosition === "Director", "Dee countersigns it: it's in force");
    a = await json(await d("/api/staff-app/approve"));
    ok(!a.jobs.some(x => x.id === j1.id || x.id === j2.id) && !a.offers.some(x => x.id === offer.id) && !a.costers.some(x => x.id === coster.id) && !a.hs.some(x => x.key === `ra${raOk.id}`) && a.hs.some(x => x.key === `ra${raHigh.id}`), "everything decided is off Dee's list; the HIGH one still waits");
  } finally {
    const users = made.users;
    if (made.ras.length) await db.hsRiskAssessment.deleteMany({ where: { id: { in: made.ras } } });
    if (made.prod) { await db.budgetLine?.deleteMany?.({ where: { productionId: made.prod } }).catch(() => {}); await db.production.delete({ where: { id: made.prod } }).catch(() => {}); }
    if (made.company) { await db.recJob.deleteMany({ where: { companyId: made.company } }); await db.recCompany.delete({ where: { id: made.company } }); }
    if (users.length) {
      await db.notification.deleteMany({ where: { userId: { in: users } } });
      await db.appSignInCode.deleteMany({ where: { email: { contains: `-${tag}@example.test` } } });
      await db.appDevice?.deleteMany?.({ where: { userId: { in: users } } }).catch(() => {});
      await db.user.deleteMany({ where: { id: { in: users } } });
    }
  }
});
