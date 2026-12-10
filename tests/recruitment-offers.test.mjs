import { run, BASE } from "./lib.mjs";

// Recruitment, stage 5 (10 Dec 2026): an offer from the company's templates (probation always typed in,
// [square brackets] must be replaced), a director's approval, signing on the person's own link (first
// answer only), onboarding (right to work before starting, two references by email, the new starter
// form with sealed bank and NI details and the policies signed), and on the start date a staff record:
// Hub login invite, staff file, job filled, Finance told; the payroll page is Finance only and logged.
// No email leaves: every address is .test.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

export default () => run("recruitment-offers", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , member, admin] = users;
  const made = { jobs: [], policies: [] };
  const email = "zz-offer-person@example.test";
  const tws = await db.recCompany.findUnique({ where: { code: "TWS" } });
  const keepApprovers = tws.approverIds;
  try {
    const core = await import("../lib/recruitmentCore.ts");
    const today = new Date().toISOString().slice(0, 10);
    const future = new Date(Date.now() + 21 * 86400e3).toISOString().slice(0, 10);
    const filled = core.fillOffer("Dear {first_name}, {job_title} at {company} from {start_date}, probation {probation}. [HR] {unknown}", { name: "Sam Example", jobTitle: "Carpenter", company: "TWS", salary: "£1", hours: null, startDate: `${future}T12:00:00Z`, probation: "6 months", location: null, employmentType: null });
    ok(filled.startsWith("Dear Sam, Carpenter at TWS from ") && filled.includes("probation 6 months. [HR] {unknown}"), "templates fill {braces} and leave [square brackets] and unknown words alone");
    const base = { jobTitle: "Carpenter", salary: "£30,000", startDate: future, probation: "3 months", letter: "Dear Sam", contract: "Terms" };
    ok("error" in core.checkOffer({ ...base, probation: "" }, today) && core.checkOffer({ ...base, probation: "" }, today).error.includes("probation"), "probation has no default: it must be typed in");
    ok("error" in core.checkOffer({ ...base, letter: "Holiday: [days a year]" }, today), "an offer with [square brackets] left can't be saved");
    ok("error" in core.checkOffer({ ...base, startDate: "2020-01-01" }, today), "a start date in the past is refused");
    ok("ok" in core.checkOffer(base, today), "a complete offer passes");
    const form = { address: "1 ZZ Street", dateOfBirth: "1990-05-01", niNumber: "ab 12 34 56 c", bankName: "ZZ Person", sortCode: "12-34-56", accountNumber: "12345678", emergencyName: "ZZ Contact", emergencyRelationship: "Partner", emergencyPhone: "07700 900123" };
    const sf = core.checkStarterForm(form, today);
    ok(sf.ok?.niNumber === "AB123456C" && sf.ok.sortCode === "123456", "starter form: NI number and sort code tidied");
    ok(core.checkStarterForm({ ...form, niNumber: "AB12" }, today).field === "niNumber" && core.checkStarterForm({ ...form, accountNumber: "123" }, today).field === "accountNumber", "starter form: a wrong NI or account number is caught");

    const m = await login(member.email), a = await login(admin.email), fl = await login(freelancer.email);
    let r = await m("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "TWS", title: "ZZ Offer carpenter", advert: "ZZ", closingDate: future }) });
    const jobId = (await r.json()).id; made.jobs.push(jobId);
    await db.recJob.update({ where: { id: jobId }, data: { approval: "approved", visibility: "internal" } });
    const p = await db.recApplicant.create({ data: { jobId, name: "ZZ Offer Person", email, stage: "culture_fit", events: { create: { kind: "applied", toStage: "new", text: "Applied" } } } });
    const post = (who, body) => who(`/api/recruitment/applicants/${p.id}/offer`, { method: "POST", body: JSON.stringify(body) });
    const panel = async (who = m) => (await who(`/api/recruitment/applicants/${p.id}/offer`)).json();

    let x = await panel();
    ok(x.templates.some(t => t.kind === "offer") && x.templates.some(t => t.kind === "contract") && x.offers.length === 0 && !x.onboarding, "the panel: the company's starter templates, no offer yet");
    ok((await fl(`/api/recruitment/applicants/${p.id}/offer`)).status === 403, "freelancers can't see offers");
    const tplText = x.templates.find(t => t.kind === "offer").body;
    r = await post(m, { action: "save", ...base, letter: tplText, contract: "Terms" });
    ok(r.status === 400 && (await r.json()).error.includes("square bracket"), "the starter template still has [square brackets], so it's refused until they're replaced");
    r = await post(m, { action: "save", ...base, letter: "Dear ZZ, we're delighted to offer you the job.", contract: "ZZ contract summary" });
    ok(r.status === 200, "the offer saved as a draft");
    ok((await post(m, { action: "save", ...base })).status === 400, "only one offer at a time");
    x = await panel();
    const offerId = x.offers[0].id;
    ok(x.offers[0].status === "draft" && (await db.recApplicant.findUnique({ where: { id: p.id } })).stage === "offer", "a draft, and they've moved to Offer");
    ok((await post(m, { action: "send", offerId })).status === 400, "a draft can't be sent: it needs approval");

    // A director's approval
    await db.recCompany.update({ where: { id: tws.id }, data: { approverIds: JSON.stringify([admin.id]) } });
    ok((await post(m, { action: "ask", offerId })).status === 200, "asked for approval");
    ok((await db.notification.count({ where: { userId: admin.id, link: `/recruitment/applicants/${p.id}`, title: { startsWith: "Approve an offer" } } })) === 1, "the named director is asked");
    ok((await post(m, { action: "approve", offerId })).status === 403, "someone not named can't approve");
    ok((await post(a, { action: "send_back", offerId })).status === 400, "sending back needs a reason");
    ok((await post(a, { action: "send_back", offerId, note: "ZZ check the salary" })).status === 200, "sent back with a reason");
    ok((await post(m, { action: "save", offerId, ...base, salary: "£31,000", letter: "Dear ZZ, we're delighted to offer you the job.", contract: "ZZ contract summary" })).status === 200, "changed after being sent back");
    await post(m, { action: "ask", offerId });
    ok((await post(a, { action: "approve", offerId })).status === 200, "the director approves");
    r = await post(m, { action: "send", offerId });
    const sent = await r.json();
    ok(r.status === 200 && sent.emailed === false && sent.link.includes("/offer/"), "sent: a link to sign (not emailed to a .test address)");
    const code = sent.link.split("/offer/")[1];

    // Signing on their own link
    const pub = (path, body, ip) => fetch(`${BASE}${path}`, body ? { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", "x-forwarded-for": ip } } : undefined);
    const view = await (await pub(`/api/careers/offer/${code}`)).json();
    ok(view.salary === "£31,000" && view.letter.includes("delighted") && !("email" in view), "the link shows the offer and nothing private");
    ok((await fetch(`${BASE}/offer/${code}`)).status === 200, "the offer page opens without signing in");
    ok((await pub(`/api/careers/offer/${code}`, { agree: true, name: "ZZ Offer Person" }, "10.8.0.1")).status === 400, "signing needs a drawn signature");
    ok((await pub(`/api/careers/offer/${code}`, { name: "ZZ Offer Person", signature: PNG }, "10.8.0.1")).status === 400, "and the tick to accept");
    const [s1, s2] = await Promise.all([1, 2].map(i => pub(`/api/careers/offer/${code}`, { agree: true, name: "ZZ Offer Person", signature: PNG }, `10.8.0.${i + 1}`)));
    ok([s1.status, s2.status].sort().join() === "200,409", "two signatures at once: only one counts");
    ok((await pub(`/api/careers/offer/${code}`, { decline: true }, "10.8.0.4")).status === 409, "a signed offer can't then be declined");
    x = await panel();
    ok(x.offers[0].status === "accepted" && x.offers[0].signedName === "ZZ Offer Person", "signed on the record");
    ok((await db.recApplicant.findUnique({ where: { id: p.id } })).stage === "offer_accepted" && x.onboarding?.items.find(i => i.key === "contract").done, "moved to Offer accepted; onboarding started with the contract ticked");

    // Policies and the new starter form
    ok((await m("/api/recruitment/doc-settings", { method: "POST", body: JSON.stringify({ what: "policy", companyId: tws.id, title: "ZZ Safety policy", body: "Wear your PPE." }) })).status === 403, "only admins add policies");
    r = await a("/api/recruitment/doc-settings", { method: "POST", body: JSON.stringify({ what: "policy", companyId: tws.id, title: "ZZ Safety policy", body: "Wear your PPE." }) });
    const polId = (await r.json()).id; made.policies.push(polId);
    const starterCode = x.onboarding.formLink.split("/starter/")[1];
    const sv = await (await pub(`/api/careers/starter/${starterCode}`)).json();
    ok(sv.policies.some(q => q.id === polId) && !sv.done, "the starter form shows the policy to sign");
    r = await pub(`/api/careers/starter/${starterCode}`, { ...form, niNumber: "nope", policyIds: [polId], signName: "ZZ Offer Person" }, "10.8.1.1");
    ok(r.status === 400 && (await r.json()).field === "niNumber", "a wrong NI number is pointed out");
    r = await pub(`/api/careers/starter/${starterCode}`, { ...form, policyIds: [], signName: "ZZ Offer Person" }, "10.8.1.1");
    ok(r.status === 400 && (await r.json()).field === "policies", "every policy must be ticked");
    ok((await pub(`/api/careers/starter/${starterCode}`, { ...form, policyIds: [polId], signName: "ZZ Offer Person" }, "10.8.1.1")).status === 200, "the form sent");
    ok((await pub(`/api/careers/starter/${starterCode}`, { ...form, policyIds: [polId], signName: "ZZ Offer Person" }, "10.8.1.1")).status === 409, "and only once");
    const obRow = await db.recOnboarding.findUnique({ where: { applicantId: p.id } });
    ok(obRow.starterSealed.startsWith("s1.") && !obRow.starterSealed.includes("12345678") && !obRow.starterSealed.includes("AB123456C"), "bank and NI details are sealed in the database");
    ok(JSON.parse(obRow.policySigns)[0].version === 1, "the policy version signed is kept");

    // References
    r = await post(m, { action: "referee", name: "ZZ Referee One", email: "zz-ref1@example.test", relationship: "Last manager" });
    const ref1 = await r.json();
    ok(r.status === 200 && ref1.emailed === false && ref1.link.includes("/reference/"), "a referee added and their link made");
    const refCode = ref1.link.split("/reference/")[1];
    const rv = await (await pub(`/api/careers/reference/${refCode}`)).json();
    ok(rv.person === "ZZ Offer Person" && !("email" in rv), "the referee's link says who it's for");
    ok((await pub(`/api/careers/reference/${refCode}`, { name: "ZZ Referee One", dates: "" , text: "Great" }, "10.8.2.1")).status === 400, "a reference needs the dates and a few lines");
    ok((await pub(`/api/careers/reference/${refCode}`, { name: "ZZ Referee One", dates: "2020 to 2024", rehire: "yes", text: "Reliable and careful." }, "10.8.2.1")).status === 200, "the reference given");
    ok((await post(m, { action: "item", key: "references", done: true })).status === 400, "references can't be ticked with only one");
    ok((await post(m, { action: "referee", name: "ZZ Referee Two", relationship: "Tutor", reply: "ZZ phone reference: good." })).status === 200, "a second added by hand");

    // Right to work: before they start
    ok((await post(m, { action: "item", key: "right_to_work", done: true })).status === 400, "right to work can't be ticked without a copy");
    const fd = new FormData(); fd.append("file", new Blob(["%PDF-1.4 ZZ passport"], { type: "application/pdf" }), "zz-passport.pdf");
    r = await fetch(`${BASE}/api/recruitment/applicants/${p.id}/offer`, { method: "POST", body: fd, headers: { cookie: m.cookie }, redirect: "manual" });
    ok(r.status === 200, "a copy of their documents added");
    ok((await post(m, { action: "item", key: "contract", done: false })).status === 400, "the automatic items can't be changed by hand");
    ok((await post(m, { action: "item", key: "kit", done: true, note: "ZZ boots size 9" })).status === 200, "kit noted and ticked");
    ok((await post(m, { action: "make_staff" })).status === 400, "not a staff record before the start date");
    ok((await post(m, { action: "item", key: "right_to_work", done: true })).status === 200, "right to work checked");
    x = await panel();
    ok(["right_to_work", "references", "contract", "starter_form", "policies", "kit"].every(k => x.onboarding.items.find(i => i.key === k).done) && !x.onboarding.items.find(i => i.key === "induction").done, "the checklist: all but induction done");

    // The start date
    await db.recOffer.update({ where: { id: offerId }, data: { startDate: new Date(`${today}T12:00:00Z`) } });
    r = await post(m, { action: "make_staff" });
    const st = await r.json();
    ok(r.status === 200 && st.missing.join() === "Induction booked", "on the start date: a staff record, with what's still to do");
    ok((await post(m, { action: "make_staff" })).status === 409, "only once");
    const files = await db.staffFile.findMany({ where: { email } });
    ok(["offer", "right_to_work", "reference", "starter_form"].every(k => files.some(f => f.kind === k)), "the staff file: signed offer, right to work, references, starter record");
    const starterPdf = files.find(f => f.kind === "starter_form");
    ok(!Buffer.from(starterPdf.fileData, "base64").toString("latin1").includes("12345678"), "the staff file has no bank numbers");
    ok((await db.userInvite.count({ where: { email, usedAt: null } })) === 1, "a Hub login invite made");
    const ap = await db.recApplicant.findUnique({ where: { id: p.id } });
    ok(ap.status === "hired" && ap.stage === "hired" && ap.deleteAfter === null, "hired, and kept (not on the delete rules)");
    ok((await db.recJob.findUnique({ where: { id: jobId } })).status === "filled", "the job is filled");
    ok((await db.notification.count({ where: { link: `/recruitment/payroll/${p.id}` } })) >= 1, "Finance is told the payroll details are ready");
    const list = await (await m("/api/recruitment/starters")).json();
    const row = list.find(s => s.applicantId === p.id);
    ok(row && row.staffAt && row.payroll === "with_finance" && row.files >= 4, "on the New starters list");

    // Finance's payroll page
    ok([401, 403].includes((await fl(`/api/recruitment/payroll/${p.id}`)).status), "freelancers can't see payroll details");
    const pay = await (await a(`/api/recruitment/payroll/${p.id}`)).json();
    ok(pay.details.accountNumber === "12345678" && pay.details.niNumber === "AB123456C", "Finance sees the details for Sage");
    ok((await db.recApplicantEvent.count({ where: { applicantId: p.id, kind: "payroll", text: { contains: "opened" } } })) === 1, "and the look is logged");
    ok((await a(`/api/recruitment/payroll/${p.id}`, { method: "POST" })).status === 200 && (await a(`/api/recruitment/payroll/${p.id}`, { method: "POST" })).status === 409, "marked as added to Sage, once");
    const sfId = files[0].id;
    ok((await m(`/api/recruitment/staff-files/${sfId}`)).status === 200 && (await fl(`/api/recruitment/staff-files/${sfId}`)).status === 403, "staff file documents: recruitment staff only");

    // Pages
    for (const path of ["/recruitment/starters", `/recruitment/applicants/${p.id}`, "/recruitment/settings", `/recruitment/payroll/${p.id}`]) {
      r = await a(path);
      const html = await r.text();
      ok(r.status === 200 && !html.includes("Application error"), `${path.replace(/\/\d+$/, "/[id]")} opens`);
    }
    for (const path of [`/starter/${starterCode}`, `/reference/${refCode}`]) ok((await fetch(`${BASE}${path}`)).status === 200, `${path.split("/")[1]} page opens without signing in`);
    ok((await fetch(`${BASE}/api/careers/offer/not-a-real-code-zz`)).status === 404, "a made-up link finds nothing");
  } finally {
    await db.recCompany.update({ where: { id: tws.id }, data: { approverIds: keepApprovers } });
    const ids = (await db.recApplicant.findMany({ where: { jobId: { in: made.jobs } }, select: { id: true } })).map(x => x.id);
    for (const id of ids) await db.notification.deleteMany({ where: { OR: [{ link: `/recruitment/applicants/${id}` }, { link: `/recruitment/payroll/${id}` }] } });
    await db.staffFile.deleteMany({ where: { email } });
    await db.userInvite.deleteMany({ where: { email } });
    if (made.policies.length) await db.recPolicy.deleteMany({ where: { id: { in: made.policies } } });
    if (made.jobs.length) await db.recJob.deleteMany({ where: { id: { in: made.jobs } } });
  }
});
