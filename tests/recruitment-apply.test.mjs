import { run, BASE } from "./lib.mjs";

// Recruitment, stage 2 (10 Dec 2026): the apply form's rules, the public jobs feed (only published,
// approved, open jobs not past their closing date; TWS site shows TWS jobs only), applying with a CV
// and photos of work, right to work "No" politely declined and not kept, bots turned away, other
// websites refused, and the application landing on the job in the Hub with its CV.
export default () => run("recruitment-apply", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const made = { jobs: [], tws: null, saved: null };
  const ip = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const apply = (fields, files = [], headers = {}) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    for (const f of files) fd.append(f.field, new Blob([f.body], { type: f.type }), f.name);
    return fetch(`${BASE}/api/careers/apply`, { method: "POST", body: fd, headers: { "x-forwarded-for": ip(), ...headers } });
  };
  const pdf = { field: "cv", name: "ZZ cv.pdf", type: "application/pdf", body: "%PDF-1.4 ZZ test CV" };
  const photo = { field: "work", name: "ZZ set.jpg", type: "image/jpeg", body: "ZZ jpeg bytes" };
  try {
    const core = await import("../lib/recruitmentCore.ts");
    const form = core.parseApplyForm(null, "TWS");
    ok(form.cv === "required" && form.phone === "required" && form.address === "off" && form.portfolio === "optional", "a TWS job's form: CV and phone required, address off, work optional");
    ok(core.parseApplyForm('{"cv":"off","phone":"nonsense","questions":[{"label":"Licence?","kind":"yesno","required":true},{"label":""}]}', "PSG").cv === "required" && core.parseApplyForm('{"phone":"nonsense"}').phone === "required" && core.parseApplyForm('{"questions":[{"label":"Licence?","kind":"yesno","required":true},{"label":""}]}').questions.length === 1, "odd settings fall back; the CV can't be switched off; blank questions dropped");
    const base = { name: "ZZ Applicant", email: "zz-applicant@example.test", phone: "07700 900123", rightToWork: "yes", consent: "job" };
    ok("ok" in core.checkApplication(form, base), "a full application passes");
    ok(core.checkApplication(form, { ...base, rightToWork: "no" }).declined?.includes("right to work"), "right to work No is politely declined");
    ok(core.checkApplication(form, { ...base, email: "nope" }).field === "email" && core.checkApplication(form, { ...base, consent: "" }).field === "consent", "a bad email or no consent choice is refused");
    const qf = { ...form, questions: [{ label: "Full UK licence?", kind: "yesno", required: true }] };
    ok(core.checkApplication(qf, base).field === "q0" && core.checkApplication(qf, { ...base, q0: "yes" }).ok.answers[0].a === "Yes", "the job's own required questions must be answered");
    ok(core.checkFiles(form, []) === "Please add your CV" && core.checkFiles(form, [{ kind: "cv", name: "x.exe", type: "application/x-msdownload", size: 10 }]).includes("PDF") && core.checkFiles(form, [{ kind: "cv", name: "x.pdf", type: "application/pdf", size: 11 * 1024 * 1024 }]).includes("10 MB") && core.checkFiles(form, [{ kind: "cv", name: "x.pdf", type: "application/pdf", size: 10 }]) === null, "CV: needed, PDF/Word/photo, up to 10 MB");
    ok(core.checkFiles({ ...form, portfolio: "off" }, [{ kind: "cv", name: "x.pdf", type: "application/pdf", size: 10 }, { kind: "work", name: "a.jpg", type: "image/jpeg", size: 10 }]) !== null, "photos of work only where the job asks for them");
    const now = new Date();
    ok(core.onCareersPages({ status: "open", approval: "approved", visibility: "published", closingDate: now }, now) && !core.onCareersPages({ status: "open", approval: "approved", visibility: "published", closingDate: new Date(now.getTime() - 2 * 86400e3) }, now) && !core.onCareersPages({ status: "open", approval: "approved", visibility: "internal", closingDate: null }, now), "careers pages: published, open and not past the closing date (closing day included)");

    // A TWS job, approved and published; a PSG job still a draft
    const a = await login(admin.email), m = await login(member.email);
    const tws = await db.recCompany.findUnique({ where: { code: "TWS" } });
    made.tws = tws.id; made.saved = tws.approverIds;
    await db.recCompany.update({ where: { id: tws.id }, data: { approverIds: "[]" } });
    const closing = new Date(Date.now() + 20 * 86400e3).toISOString().slice(0, 10);
    let r = await m("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "TWS", title: "ZZ Apply carpenter", advert: "ZZ Build sets.", closingDate: closing, salary: "£[TBC]", location: "Stoke-on-Trent" }) });
    const id = (await r.json()).id; made.jobs.push(id);
    r = await m("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "PSG", title: "ZZ Apply draft", advert: "ZZ", closingDate: closing }) });
    const draftId = (await r.json()).id; made.jobs.push(draftId);
    ok((await m(`/api/recruitment/jobs/${id}`, { method: "PUT", body: JSON.stringify({ applyForm: { ...form, questions: [{ label: "ZZ Can you use a table saw?", kind: "yesno", required: true }] } }) })).status === 200, "the apply form gets a question of its own");
    await m(`/api/recruitment/jobs/${id}/approval`, { method: "POST", body: JSON.stringify({ action: "ask" }) });
    await a(`/api/recruitment/jobs/${id}/approval`, { method: "POST", body: JSON.stringify({ action: "approve", postAs: "published" }) });
    let j = await (await m(`/api/recruitment/jobs/${id}`)).json();
    ok(j.state.label === "Live" && j.postedAt && j.applyForm.questions.length === 1, "approved and published, with its posting date");

    // The public feed: no sign-in
    let feed = await (await fetch(`${BASE}/api/careers/jobs?site=tws`)).json();
    const fj = feed.jobs.find(x => x.slug === j.slug);
    ok(fj && fj.company.code === "TWS" && fj.applyForm.questions[0].label.startsWith("ZZ Can you") && !("hiringManagerId" in fj) && !("approvalNote" in fj), "the TWS site's feed has the job and its form, and nothing internal");
    ok(feed.jobs.every(x => x.company.code === "TWS"), "the TWS site shows TWS jobs only");
    feed = await (await fetch(`${BASE}/api/careers/jobs?site=psg`)).json();
    ok(feed.jobs.some(x => x.slug === j.slug) && !feed.jobs.some(x => x.title === "ZZ Apply draft"), "the PSG site shows both companies' published jobs, never a draft");
    ok((await fetch(`${BASE}/api/careers/jobs/${j.slug}`)).status === 200 && (await fetch(`${BASE}/api/careers/jobs/zz-not-a-job`)).status === 404, "one job by its address");

    // Applying
    const fields = { job: j.slug, site: "tws", name: "ZZ Applicant", email: "zz-applicant@example.test", phone: "07700 900123", rightToWork: "yes", consent: "any", q0: "yes", startedAt: String(Date.now() - 60000) };
    r = await apply({ ...fields, website: "spam.example" }, [pdf]);
    ok(r.status === 200 && (await db.recApplicant.count({ where: { jobId: id } })) === 0, "a bot (hidden field filled) gets a polite reply and nothing is kept");
    r = await apply({ ...fields, startedAt: String(Date.now()) }, [pdf]);
    ok((await db.recApplicant.count({ where: { jobId: id } })) === 0, "…and so does a form sent within 2 seconds");
    r = await apply(fields, [pdf], { Origin: "https://evil.example" });
    ok(r.status === 403, "another website can't post applications");
    r = await apply({ ...fields, rightToWork: "no" }, [pdf]);
    let d = await r.json();
    ok(r.status === 200 && d.declined && (await db.recApplicant.count({ where: { jobId: id } })) === 0, "no right to work: declined politely, nothing kept");
    r = await apply({ ...fields, q0: "" }, [pdf]);
    ok(r.status === 400 && (await r.json()).field === "q0", "the job's question must be answered");
    r = await apply(fields, []);
    ok(r.status === 400 && (await r.json()).error === "Please add your CV", "a CV is needed");
    r = await apply({ ...fields, job: `${j.slug}`, site: "tws" }, [pdf, photo], { Origin: "https://www.workshop-stoke.co.uk" });
    ok(r.status === 201 && r.headers.get("access-control-allow-origin") === "https://www.workshop-stoke.co.uk", "an application with a CV and a photo of work from the TWS site lands");
    const app = await db.recApplicant.findFirst({ where: { jobId: id }, include: { files: true } });
    ok(app && app.source === "tws_site" && app.consent === "any" && app.deleteAfter && JSON.parse(app.answers)[0].a === "Yes" && app.files.length === 2 && app.stage === "new", "kept with its source, talent pool consent (12 months), answer and both files, at New");
    ok((await db.notification.count({ where: { userId: member.id, link: `/recruitment/jobs/${id}` } })) >= 1, "the hiring manager is told");
    r = await apply({ ...fields, job: (await db.recJob.findUnique({ where: { id: draftId } })).slug }, [pdf]);
    ok(r.status === 410, "a draft job doesn't take applications");

    // In the Hub
    j = await (await m(`/api/recruitment/jobs/${id}`)).json();
    ok(j.applicants.length === 1 && j.applicants[0].source === "TWS careers page" && j.applicants[0].files.some(f => f.kind === "cv"), "the applicant shows on the job with their CV");
    const cv = j.applicants[0].files.find(f => f.kind === "cv");
    r = await m(`/api/recruitment/files/${cv.id}`);
    ok(r.status === 200 && (await r.text()).includes("ZZ test CV"), "staff open the CV");
    ok((await fetch(`${BASE}/api/recruitment/files/${cv.id}`, { redirect: "manual" })).status !== 200, "the CV isn't public");
    ok((await m(`/api/recruitment/jobs/${id}`, { method: "PUT", body: JSON.stringify({ status: "closed" }) })).status === 200, "the job is closed");
    feed = await (await fetch(`${BASE}/api/careers/jobs`)).json();
    ok(!feed.jobs.some(x => x.slug === j.slug), "a closed job leaves the careers pages");
  } finally {
    if (made.jobs.length) await db.recJob.deleteMany({ where: { id: { in: made.jobs } } });
    if (made.tws) await db.recCompany.update({ where: { id: made.tws }, data: { approverIds: made.saved } });
  }
});
