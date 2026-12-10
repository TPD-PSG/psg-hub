import { run, BASE } from "./lib.mjs";

// Recruitment, stage 6 (10 Dec 2026): the Indeed and LinkedIn feeds (published jobs only, links back
// to our websites with ?via= so the source shows), the talent pool (any-job consent, put forward for
// another job, the "can we keep your details?" link), the keeping rules (this job only: months after
// the job closes; talent pool: months after they agreed; hired people never), reports, and the
// one-off move from Sage from a snapshot file (open jobs + talent pool only). No email leaves (.test),
// Sage itself is never called (only a file), and nothing outside ZZ test data is deleted.

export default () => run("recruitment-pool", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , member, admin] = users;
  const made = { jobs: [] };
  const keepRow = await db.setting.findUnique({ where: { key: "rec_keep_months" } });
  const liRow = await db.setting.findUnique({ where: { key: "rec_linkedin_company_ids" } });
  const lastImport = (await db.recSageImport.findFirst({ orderBy: { id: "desc" } }))?.id ?? 0;
  const lastLog = (await db.recDeletionLog.findFirst({ orderBy: { id: "desc" } }))?.id ?? 0;
  const ago = (days) => new Date(Date.now() - days * 86400e3);
  try {
    const core = await import("../lib/recruitmentCore.ts");
    ok(core.addMonths(new Date("2026-01-31T10:00:00Z"), 1).toISOString().startsWith("2026-02-28") && core.addMonths(new Date("2026-03-15T00:00:00Z"), 12).toISOString().startsWith("2027-03-15"), "months are added the calendar way (31 Jan + 1 = 28 Feb)");
    const keep = { jobOnlyMonths: 6, talentPoolMonths: 12 };
    const closed = { status: "closed", closedAt: new Date("2026-01-10T00:00:00Z") };
    ok(core.deleteDue({ consent: "job", consentAt: new Date("2025-12-01"), status: "disqualified", job: closed }, keep).at.toISOString().startsWith("2026-07-10"), "this job only: deleted 6 months after the job closed");
    ok(core.deleteDue({ consent: "job", consentAt: new Date("2025-12-01"), status: "disqualified", job: { status: "open", closedAt: null } }, keep) === null, "this job only: kept while the job is open");
    ok(core.deleteDue({ consent: "any", consentAt: new Date("2025-12-01T00:00:00Z"), status: "disqualified", job: closed }, keep).at.toISOString().startsWith("2026-12-01") && core.deleteDue({ consent: "any", consentAt: new Date("2025-12-01"), status: "disqualified", job: closed }, keep).rule === "talent_pool", "talent pool: 12 months after they agreed");
    ok(core.deleteDue({ consent: "any", consentAt: new Date("2020-01-01"), status: "active", job: { status: "open", closedAt: null } }, keep) === null, "talent pool: not while they're still in the running on an open job");
    ok(core.deleteDue({ consent: "job", consentAt: new Date("2020-01-01"), status: "hired", job: closed }, keep) === null, "hired people are never deleted here");
    ok(JSON.stringify(core.parseKeep('{"jobOnlyMonths":0,"talentPoolMonths":"x"}')) === JSON.stringify(keep) && core.parseKeep('{"jobOnlyMonths":3}').jobOnlyMonths === 3, "odd keeping settings fall back to 6 and 12");
    const item = { slug: "zz-a", title: "ZZ <Rigger> & co", company: "PSG", code: "PSG", location: null, employmentType: "Part time", salary: "£12 an hour", advert: "Line one\nEnd ]]> here", postedAt: "2026-12-01T09:00:00Z", closingDate: "2026-12-31", url: "https://site.example/careers/zz-a?via=indeed" };
    const ix = core.indeedXml([item], "https://site.example");
    ok(ix.includes("<title><![CDATA[ZZ <Rigger> & co]]></title>") && ix.includes("]]]]><![CDATA[>") && ix.includes("<jobtype><![CDATA[parttime]]>") && ix.includes("<country><![CDATA[GB]]>") && ix.includes("Line one<br>End"), "Indeed's feed: CDATA kept safe, job type, country, line breaks");
    const lx = core.linkedinXml([item], { PSG: "12345" }, "https://site.example");
    ok(lx.includes("<companyId><![CDATA[12345]]>") && lx.includes("<jobtype><![CDATA[PART_TIME]]>") && lx.includes("Salary: £12 an hour") && lx.includes("<applyUrl>"), "LinkedIn's feed: company id, job type, salary in the description");
    ok(core.median([5, 1, 3]) === 3 && core.median([1, 2, 3, 10]) === 2.5 && core.median([]) === null, "median days");
    ok(core.sageStage("Phone screening") === "phone_screen" && core.sageStage("First interview") === "interview" && core.sageStage("Offer accepted") === "offer_accepted" && core.sageStage("Something odd") === "new", "Sage's stage names map onto ours");
    ok(core.sageConsent("Any position") === "any" && core.sageConsent("This position") === "job" && core.sageConsent(null) === "job", "Sage consent: any position = talent pool; anything else = this job only");
    ok(core.sageGuessCompany("CNC operator", null) === "TWS" && core.sageGuessCompany("Production manager", "Office") === "PSG", "a first guess at each Sage job's company");

    const m = await login(member.email), a = await login(admin.email), fl = await login(freelancer.email);

    // ── Job boards ──
    let r = await m("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "TWS", title: "ZZ Pool scenic carpenter", advert: "ZZ build scenery", closingDate: new Date(Date.now() + 20 * 86400e3).toISOString().slice(0, 10), employmentType: "Full time" }) });
    const liveId = (await r.json()).id; made.jobs.push(liveId);
    await db.recJob.update({ where: { id: liveId }, data: { approval: "approved", visibility: "published", postedAt: new Date() } });
    r = await m("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "PSG", title: "ZZ Pool draft job", advert: "ZZ" }) });
    made.jobs.push((await r.json()).id);
    const live = await db.recJob.findUnique({ where: { id: liveId } });
    r = await fetch(`${BASE}/api/careers/indeed.xml`);
    const ind = await r.text();
    ok(r.status === 200 && (r.headers.get("content-type") ?? "").includes("xml") && ind.includes("ZZ Pool scenic carpenter") && ind.includes(`/careers/${live.slug}?via=indeed`) && !ind.includes("ZZ Pool draft job"), "Indeed's feed: public, published jobs only, linking to the TWS careers page with ?via=indeed");
    const lin = await (await fetch(`${BASE}/api/careers/linkedin.xml`)).text();
    ok(lin.includes(`?via=linkedin`) && lin.includes("FULL_TIME") && !lin.includes("ZZ Pool draft job"), "LinkedIn's feed too");
    const fd = new FormData();
    for (const [k, v] of Object.entries({ job: live.slug, site: "tws", via: "indeed", name: "ZZ Indeed Applicant", email: "zz-indeed@example.test", phone: "07700 900123", rightToWork: "yes", consent: "job", startedAt: String(Date.now() - 60000) })) fd.append(k, v);
    fd.append("cv", new Blob(["%PDF-1.4 ZZ"], { type: "application/pdf" }), "ZZ cv.pdf");
    r = await fetch(`${BASE}/api/careers/apply`, { method: "POST", body: fd, headers: { "x-forwarded-for": "10.9.0.1" } });
    const viaApp = await db.recApplicant.findFirst({ where: { email: "zz-indeed@example.test" } });
    ok(r.status === 201 && viaApp?.source === "indeed", "someone who came from Indeed shows Indeed as their source");

    ok((await (await m("/api/recruitment/boards")).json()).feeds.indeed.endsWith("/api/careers/indeed.xml"), "the job boards page shows the feed addresses");
    ok((await m("/api/recruitment/boards", { method: "POST", body: JSON.stringify({ keep: { jobOnlyMonths: 3, talentPoolMonths: 6 } }) })).status === 403, "only admins change the keeping rules");
    ok((await a("/api/recruitment/boards", { method: "POST", body: JSON.stringify({ keep: { jobOnlyMonths: 0, talentPoolMonths: 6 } }) })).status === 400, "months must be 1 to 60");
    ok((await a("/api/recruitment/boards", { method: "POST", body: JSON.stringify({ linkedin: { PSG: "not-a-number" } }) })).status === 400, "a LinkedIn id is a number");
    ok((await a("/api/recruitment/boards", { method: "POST", body: JSON.stringify({ keep: { jobOnlyMonths: 6, talentPoolMonths: 12 }, linkedin: { PSG: "123456", TWS: "" } }) })).status === 200 && (await fetch(`${BASE}/api/careers/linkedin.xml`).then(x => x.text())).includes("123456") === false, "saved (the PSG id only goes on PSG jobs; this feed's job is TWS)");
    ok((await fl("/api/recruitment/boards")).status === 403, "freelancers can't see Recruitment");

    // ── Talent pool ──
    const old = await db.recJob.create({ data: { companyId: live.companyId, slug: `zz-pool-old-${Date.now()}`, title: "ZZ Pool old job", status: "closed", closedAt: ago(30), createdById: member.id } });
    made.jobs.push(old.id);
    const pooled = await db.recApplicant.create({ data: { jobId: old.id, name: "ZZ Pool Person", email: "zz-pool@example.test", consent: "any", consentAt: ago(40), status: "disqualified", experience: JSON.stringify([{ role: "ZZ Scenic painter" }]), files: { create: { kind: "cv", name: "ZZ cv.pdf", mime: "application/pdf", size: 3, fileData: "Wlpa" } } } });
    let pool = await (await m("/api/recruitment/pool")).json();
    let row = pool.people.find(p => p.id === pooled.id);
    ok(row && row.roles[0] === "ZZ Scenic painter" && row.deleteOn && new Date(row.deleteOn) > new Date(), "the pool shows people who agreed to any job, with their delete date");
    ok(!pool.people.some(p => p.id === viaApp.id), "this-job-only applicants aren't in the pool");
    ok((await (await m("/api/recruitment/pool?q=scenic%20painter")).json()).people.some(p => p.id === pooled.id) && !(await (await m("/api/recruitment/pool?q=zz-nothing-matches")).json()).people.length, "search by experience");
    ok((await fl("/api/recruitment/pool")).status === 403, "freelancers can't see the pool");
    r = await m("/api/recruitment/pool", { method: "POST", body: JSON.stringify({ action: "add", id: pooled.id, jobId: liveId }) });
    const added = await r.json();
    const copy = added.id ? await db.recApplicant.findUnique({ where: { id: added.id }, include: { files: true } }) : null;
    ok(r.status === 200 && copy?.jobId === liveId && copy.source === "talent_pool" && copy.files.length === 1 && copy.stage === "new", "put forward for an open job: a new application with their CV");
    ok((await m("/api/recruitment/pool", { method: "POST", body: JSON.stringify({ action: "add", id: pooled.id, jobId: liveId }) })).status === 400, "not twice on the same job");
    ok((await m("/api/recruitment/pool", { method: "POST", body: JSON.stringify({ action: "add", id: pooled.id, jobId: old.id }) })).status === 400, "only open jobs");
    r = await m("/api/recruitment/pool", { method: "POST", body: JSON.stringify({ action: "ask", id: pooled.id }) });
    const asked = await r.json();
    ok(r.status === 200 && asked.emailed === false && asked.link.includes("/stay/"), "asked to agree again: a link (not emailed to a .test address)");
    const code = asked.link.split("/stay/")[1];
    const pub = (body, ip = "10.9.1.1") => fetch(`${BASE}/api/careers/stay/${code}`, body ? { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", "x-forwarded-for": ip } } : undefined);
    const sv = await (await pub()).json();
    ok(sv.name === "ZZ" && sv.months === 12 && !("email" in sv), "the link says whose it is and nothing private");
    ok((await fetch(`${BASE}/stay/${code}`)).status === 200, "the page opens without signing in");
    ok((await pub({ yes: "maybe" })).status === 400, "yes or no only");
    r = await pub({ yes: true });
    const after = await db.recApplicant.findUnique({ where: { id: pooled.id } });
    ok(r.status === 200 && after.consentAt > ago(1) && after.consentCode === null && after.deleteAfter > new Date(Date.now() + 360 * 86400e3), "they agreed: kept for another 12 months, link used up");
    ok((await pub()).status === 404, "the link only works once");
    // "No, delete my details now"
    const gone = await db.recApplicant.create({ data: { jobId: old.id, name: "ZZ Pool Leaver", email: "zz-leaver@example.test", consent: "any", consentAt: ago(10), status: "disqualified" } });
    const goneCode = (await (await m("/api/recruitment/pool", { method: "POST", body: JSON.stringify({ action: "ask", id: gone.id }) })).json()).link.split("/stay/")[1];
    r = await fetch(`${BASE}/api/careers/stay/${goneCode}`, { method: "POST", body: JSON.stringify({ yes: false }), headers: { "Content-Type": "application/json", "x-forwarded-for": "10.9.1.2" } });
    ok(r.status === 200 && (await r.json()).deleted === true && !(await db.recApplicant.findUnique({ where: { id: gone.id } })), "they asked to be deleted: gone at once");
    ok((await db.recDeletionLog.count({ where: { id: { gt: lastLog }, rule: "talent_pool", count: 1 } })) === 1, "only a count is kept");

    // ── Keeping rules: the hourly run ──
    const longClosed = await db.recJob.create({ data: { companyId: live.companyId, slug: `zz-pool-long-${Date.now()}`, title: "ZZ Pool long-closed job", status: "closed", closedAt: ago(200), createdById: member.id } });
    made.jobs.push(longClosed.id);
    const jobOnly = await db.recApplicant.create({ data: { jobId: longClosed.id, name: "ZZ Job Only", email: "zz-jobonly@example.test", consent: "job", consentAt: ago(230), status: "disqualified" } });
    const oldPool = await db.recApplicant.create({ data: { jobId: longClosed.id, name: "ZZ Old Pool", email: "zz-oldpool@example.test", consent: "any", consentAt: ago(400), status: "disqualified" } });
    const hired = await db.recApplicant.create({ data: { jobId: longClosed.id, name: "ZZ Hired", email: "zz-hired@example.test", consent: "job", consentAt: ago(230), status: "hired" } });
    const fresh = await db.recApplicant.create({ data: { jobId: old.id, name: "ZZ Fresh", email: "zz-fresh@example.test", consent: "job", consentAt: ago(40), status: "disqualified" } });
    // Make sure only ZZ rows are due before running it locally
    const rows = await db.recApplicant.findMany({ where: { status: { not: "hired" } }, select: { id: true, name: true, consent: true, consentAt: true, status: true, job: { select: { status: true, closedAt: true } }, offers: { where: { status: "accepted" }, select: { id: true } } } });
    const due = rows.filter(x => !x.offers.length && core.deleteDue(x, keep) && core.deleteDue(x, keep).at <= new Date());
    const notZZ = due.filter(x => !x.name.startsWith("ZZ"));
    ok(!notZZ.length, `nothing but ZZ test applicants is due locally (${notZZ.length} others)`);
    if (!notZZ.length) {
      ok((await m("/api/recruitment/boards", { method: "POST", body: JSON.stringify({ action: "run" }) })).status === 403, "only admins run it by hand");
      ok((await (await a("/api/recruitment/boards")).json()).due >= 2, "the job boards page says how many are due");
      const res = await (await a("/api/recruitment/boards", { method: "POST", body: JSON.stringify({ action: "run" }) })).json();
      const left = await db.recApplicant.findMany({ where: { id: { in: [jobOnly.id, oldPool.id, hired.id, fresh.id] } }, select: { id: true } });
      ok(res.jobOnly >= 1 && res.talentPool >= 1 && left.map(x => x.id).sort().join() === [hired.id, fresh.id].sort().join(), "deleted: this-job-only 6 months after closing, talent pool 12 months after agreeing; hired and recent kept");
    }

    // ── Reports ──
    const signed = await db.recApplicant.create({ data: { jobId: liveId, name: "ZZ Signed", email: "zz-signed@example.test", createdAt: ago(12), source: "linkedin", stage: "offer_accepted", offers: { create: { status: "accepted", jobTitle: "ZZ", salary: "£1", startDate: new Date(Date.now() + 9 * 86400e3), probation: "3 months", letter: "ZZ", contract: "ZZ", code: `zzpoolsigned${Date.now()}`, signedAt: ago(2) } } } });
    const rep = await (await m(`/api/recruitment/reports?from=${ago(60).toISOString().slice(0, 10)}&company=TWS`)).json();
    ok(rep.total >= 3 && rep.bySource.some(s => s.source === "Indeed" && s.applicants >= 1) && rep.bySource.some(s => s.source === "LinkedIn" && s.hired >= 1), "reports: applicants by source, with hires");
    ok(rep.byStage.length === core.DEFAULT_STAGES.length && rep.byStage.find(s => s.key === "new").active >= 1, "reports: applicants by stage");
    ok(rep.daysToHire.hires.some(h => h.id === signed.id && h.days === 10) && rep.daysToHire.median !== null, "days to hire: applied to signed");
    ok(rep.jobs.some(j => j.id === liveId && j.applicants >= 3), "each job's numbers");
    ok((await fl("/api/recruitment/reports")).status === 403, "freelancers can't see reports");
    ok((await m("/recruitment/reports")).status === 200 && (await m("/recruitment/pool")).status === 200 && (await m("/recruitment/boards")).status === 200 && (await a("/recruitment/sage")).status === 200, "the pages open");

    // ── The move from Sage (a snapshot file; Sage itself is never called) ──
    const snap = {
      positions: [
        { id: "zz-s1", title: "ZZ Sage production manager", status: "open", department: { name: "Office" } },
        { id: "zz-s2", title: "ZZ Sage CNC operator", status: "open" },
        { id: "zz-s3", title: "ZZ Sage old rigger", status: "closed", closed_at: "2026-06-01T00:00:00Z" },
        { id: "zz-s4", title: "ZZ Sage closed no pool", status: "closed" },
      ],
      applicants: [
        { id: "zz-a1", position_id: "zz-s1", first_name: "ZZ", last_name: "Sage One", email: "zz-sage1@example.test", stage: { name: "First interview" }, source: "Indeed", consent: "This position", created_at: "2026-11-20T10:00:00Z", comments: [{ author: { name: "ZZ Manager" }, text: "ZZ strong CV", created_at: "2026-11-21T10:00:00Z" }], actions: [{ description: "Moved to First interview", created_at: "2026-11-22T10:00:00Z" }], files: [{ name: "ZZ cv.pdf", content_type: "application/pdf", data: "JVBERi0xLjQgWlo=" }, { name: "ZZ elsewhere.pdf", url: "https://evil.example/cv.pdf" }] },
        { id: "zz-a2", position_id: "zz-s2", full_name: "ZZ Sage Two", email: "zz-sage2@example.test", stage: "Rejected", consent: "Any position", created_at: "2026-10-01T10:00:00Z" },
        { id: "zz-a3", position_id: "zz-s3", full_name: "ZZ Sage Three", email: "zz-sage3@example.test", stage: "CV review", consent: "Any position", created_at: "2026-05-01T10:00:00Z" },
        { id: "zz-a4", position_id: "zz-s3", full_name: "ZZ Sage Four", email: "zz-sage4@example.test", stage: "CV review", consent: "This position" },
        { id: "zz-a5", position_id: "zz-s4", full_name: "ZZ Sage Five", email: "zz-sage5@example.test", consent: "This position" },
        { id: "zz-a6", position_id: "zz-s1", full_name: "ZZ Sage Hired", email: "zz-sage6@example.test", stage: "Hired", consent: "Any position" },
        { id: "zz-a7", position_id: "zz-s1", full_name: "ZZ No Email", email: "not-an-email" },
      ],
    };
    const up = (who, body) => { const f = new FormData(); f.append("file", new Blob([body], { type: "application/json" }), "zz-snapshot.json"); return fetch(`${BASE}/api/recruitment/sage`, { method: "POST", body: f, headers: { cookie: who.cookie }, redirect: "manual" }); };
    ok((await m("/api/recruitment/sage")).status === 403 && (await up(m, JSON.stringify(snap))).status === 403, "only admins move data from Sage");
    ok((await up(a, "not json")).status === 400 && (await up(a, JSON.stringify({ positions: [] }))).status === 400, "a file that isn't a snapshot is refused");
    ok((await a("/api/recruitment/sage", { method: "POST", body: JSON.stringify({ action: "check" }) })).status === 400, "without Sage keys, reading Sage says so (and never calls it)");
    ok((await up(a, JSON.stringify(snap))).status === 200, "a snapshot file checked");
    let page = await (await a("/api/recruitment/sage")).json();
    const v = page.last;
    ok(v.status === "checked" && v.totals.jobs === 4 && v.totals.applicants === 6 && v.totals.files === 2, "read: 4 jobs, 6 applicants (one with no real email left out), 2 files");
    ok(v.moving.jobs === 3 && v.moving.applicants === 3 && v.moving.talentPool === 2 && v.leftBehind.applicants === 3, "moving: open jobs with everyone, the closed job's talent pool only; hired and this-job-only on closed jobs stay");
    ok(v.jobs.find(j => j.sageId === "zz-s2").company === "TWS" && v.jobs.find(j => j.sageId === "zz-s1").company === "PSG" && !v.jobs.find(j => j.sageId === "zz-s4").moving, "companies guessed; the closed job with no pool doesn't move");
    ok((await a("/api/recruitment/sage", { method: "POST", body: JSON.stringify({ action: "company", id: v.id, sageId: "zz-s3", company: "TWS" }) })).status === 200 && (await a("/api/recruitment/sage", { method: "POST", body: JSON.stringify({ action: "company", id: v.id, sageId: "zz-s3", company: "XYZ" }) })).status === 400, "a job's company changed (PSG or TWS only)");
    const [i1, i2] = await Promise.all([1, 2].map(() => a("/api/recruitment/sage", { method: "POST", body: JSON.stringify({ action: "import", id: v.id }) })));
    ok([i1.status, i2.status].sort().join() === "200,400", "pressed twice at once: it moves once");
    const s = (await (i1.status === 200 ? i1 : i2).json()).summary;
    ok(s.jobs === 3 && s.applicants === 3 && s.talentPool === 2 && s.files === 1 && s.filesMissed === 1 && s.comments === 1, "moved: 3 jobs, 3 applicants, the CV copied, a file from anywhere but Sage not fetched");
    const sj = await db.recJob.findMany({ where: { sageId: { in: ["zz-s1", "zz-s2", "zz-s3", "zz-s4"] } }, include: { company: true } });
    made.jobs.push(...sj.map(j => j.id));
    const j1 = sj.find(j => j.sageId === "zz-s1"), j3 = sj.find(j => j.sageId === "zz-s3");
    ok(sj.length === 3 && j1.status === "open" && j1.visibility === "draft" && j1.team === "Office" && j3.status === "closed" && j3.company.code === "TWS", "open jobs arrive as drafts to check; the closed one is history, under the chosen company");
    const a1 = await db.recApplicant.findUnique({ where: { sageId: "zz-a1" }, include: { comments: true, events: true, files: true } });
    ok(a1 && a1.source === "sage" && a1.stage === "interview" && a1.consent === "job" && a1.comments[0].text.includes("ZZ Manager (in Sage): ZZ strong CV") && a1.events.some(e => e.text === "Sage: Moved to First interview") && a1.files[0].kind === "cv", "an applicant: stage, comments, history and CV moved");
    const a2 = await db.recApplicant.findUnique({ where: { sageId: "zz-a2" } });
    ok(a2?.status === "disqualified" && a2.consent === "any" && a2.deleteAfter, "rejected in Sage = disqualified; any position = talent pool with a delete date");
    ok(!(await db.recApplicant.count({ where: { sageId: { in: ["zz-a4", "zz-a5", "zz-a6"] } } })), "left in Sage: this-job-only on closed jobs, and hired people");
    page = await (await a("/api/recruitment/sage")).json();
    ok(page.done && (await up(a, JSON.stringify(snap))).status === 400, "done: it can't be run again");
  } finally {
    await db.recSageImport.deleteMany({ where: { id: { gt: lastImport } } });
    await db.recDeletionLog.deleteMany({ where: { id: { gt: lastLog } } });
    await db.recApplicant.deleteMany({ where: { jobId: { in: made.jobs } } });
    await db.recJob.deleteMany({ where: { id: { in: made.jobs } } });
    for (const [key, row] of [["rec_keep_months", keepRow], ["rec_linkedin_company_ids", liRow]]) {
      if (row) await db.setting.update({ where: { key }, data: { value: row.value } });
      else await db.setting.deleteMany({ where: { key } });
    }
  }
});
