import { run } from "./lib.mjs";

// Recruitment, stage 1 (10 Dec 2026): the rules, who may use it, writing a job, the director's
// approval before posting (named approvers per company; admins only while none are named), who can
// see a job, closing it, templates and the overview.
export default () => run("recruitment-jobs", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const made = { jobs: [], templates: [], saved: null };
  try {
    const core = await import("../lib/recruitmentCore.ts");
    ok(core.DEFAULT_STAGES.length === 10 && core.DEFAULT_STAGES[0].label === "New" && core.DEFAULT_STAGES[9].label === "Hired", "the ten Sage stages, New to Hired");
    ok(core.jobSlug("Workshop carpenter", "TWS", () => false) === "workshop-carpenter-tws" && core.jobSlug("Workshop carpenter", "TWS", s => s === "workshop-carpenter-tws") === "workshop-carpenter-tws-2", "careers page addresses are tidy and never clash");
    ok(core.canApprove({ userId: 5, role: "member" }, [5, 6]) && !core.canApprove({ userId: 7, role: "admin" }, [5, 6]) && core.canApprove({ userId: 7, role: "admin" }, []) && !core.canApprove({ userId: 5, role: "member" }, []), "named approvers decide; admins only while none are named");
    ok(core.visibilityError("published", "pending") && core.visibilityError("internal", "none") && !core.visibilityError("published", "approved") && !core.visibilityError("draft", "pending"), "Internal or Published only once approved; Draft always");
    ok(core.jobState({ status: "open", approval: "approved", visibility: "published" }).label === "Live" && core.jobState({ status: "open", approval: "pending", visibility: "draft" }).label === "Waiting for approval" && core.jobState({ status: "closed", approval: "approved", visibility: "draft" }).label === "Closed", "a job's state in lists");
    ok(core.readyToAsk({ title: "X", advert: "", closingDate: null, hiringManagerId: 1 }).join() === "the advert,a closing date", "what's missing before asking for approval");
    ok(JSON.stringify(core.parseIds('[3,"4",3,-1,"x"]')) === "[3,4]" && core.parseIds("rubbish").length === 0, "approver lists are cleaned");

    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);
    ok((await f("/api/recruitment/overview")).status === 403 && (await c("/api/recruitment/jobs")).status === 403, "freelancers and clients don't see Recruitment");
    let d = await (await m("/api/recruitment/overview")).json();
    ok(d.companies.map(x => x.code).join() === "PSG,TWS", "two companies: Production Solutions Group and The Workshop Stoke");

    // Clear the approvers for the test, keeping what was there to put back
    made.saved = await db.recCompany.findMany({ select: { id: true, approverIds: true } });
    const tws = await db.recCompany.findUnique({ where: { code: "TWS" } });
    await db.recCompany.updateMany({ data: { approverIds: "[]" } });

    // A member writes a job
    ok((await m("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "XYZ", title: "ZZ" }) })).status === 400, "a job needs one of the two companies");
    ok((await m("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "TWS", title: " " }) })).status === 400, "…and a title");
    let r = await m("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "TWS", title: "ZZ Scenic artist", team: "Paint shop", priority: "high", numberToHire: 1 }) });
    const { id } = await r.json(); made.jobs.push(id);
    let j = await (await m(`/api/recruitment/jobs/${id}`)).json();
    ok(r.status === 200 && j.visibility === "draft" && j.approval === "none" && j.slug.startsWith("zz-scenic-artist-tws") && j.hiringManagerId === member.id, "it starts as a draft, with them as hiring manager");
    ok((await m(`/api/recruitment/jobs/${id}`, { method: "PUT", body: JSON.stringify({ visibility: "published" }) })).status === 400, "it can't be published before approval");
    r = await m(`/api/recruitment/jobs/${id}/approval`, { method: "POST", body: JSON.stringify({ action: "ask" }) });
    ok(r.status === 400 && (await r.json()).error.includes("the advert"), "it can't go for approval without the advert and a closing date");
    const closing = new Date(Date.now() + 20 * 86400e3).toISOString().slice(0, 10);
    ok((await m(`/api/recruitment/jobs/${id}`, { method: "PUT", body: JSON.stringify({ advert: "ZZ Paint sets for touring theatre.", closingDate: closing, salary: "£[TBC]" }) })).status === 200, "the advert and closing date are added");
    ok((await m(`/api/recruitment/jobs/${id}/approval`, { method: "POST", body: JSON.stringify({ action: "ask" }) })).status === 200, "sent for approval");
    j = await (await m(`/api/recruitment/jobs/${id}`)).json();
    ok(j.approval === "pending" && j.state.label === "Waiting for approval" && j.canApprove === false, "waiting; the member can't approve it");
    ok((await db.notification.count({ where: { userId: admin.id, link: `/recruitment/jobs/${id}` } })) === 1, "with no approvers named, admins are told");

    // Named approvers: the member for TWS; now the admin can't approve, the member can
    ok((await m("/api/recruitment/settings", { method: "PUT", body: JSON.stringify({ companies: [{ id: tws.id, entityId: tws.entityId, approverIds: [member.id] }] }) })).status === 403, "only admins name approvers");
    ok((await a("/api/recruitment/settings", { method: "PUT", body: JSON.stringify({ companies: [{ id: tws.id, entityId: tws.entityId, approverIds: [free.id] }] }) })).status === 400, "approvers must be Hub staff");
    ok((await a("/api/recruitment/settings", { method: "PUT", body: JSON.stringify({ companies: [{ id: tws.id, entityId: tws.entityId, approverIds: [member.id] }] }) })).status === 200, "an admin names the TWS approver");
    const s = await (await a("/api/recruitment/settings")).json();
    ok(s.companies.find(x => x.code === "TWS").approvers.length === 1 && s.admin === true, "the approver shows in settings");
    r = await a(`/api/recruitment/jobs/${id}/approval`, { method: "POST", body: JSON.stringify({ action: "approve" }) });
    ok(r.status === 403, "an admin who isn't named can't approve once approvers are named");
    ok((await m(`/api/recruitment/jobs/${id}`, { method: "PUT", body: JSON.stringify({ company: "PSG" }) })).status === 400, "a job waiting for approval can't move company");
    ok((await m(`/api/recruitment/jobs/${id}/approval`, { method: "POST", body: JSON.stringify({ action: "send_back" }) })).status === 400, "sending back needs a note");
    ok((await m(`/api/recruitment/jobs/${id}/approval`, { method: "POST", body: JSON.stringify({ action: "send_back", note: "ZZ add the salary" }) })).status === 200, "sent back with a note");
    j = await (await m(`/api/recruitment/jobs/${id}`)).json();
    ok(j.approval === "sent_back" && j.approvalNote === "ZZ add the salary" && j.state.label === "Sent back", "it shows as sent back, with the note");
    await m(`/api/recruitment/jobs/${id}/approval`, { method: "POST", body: JSON.stringify({ action: "ask" }) });
    r = await m(`/api/recruitment/jobs/${id}/approval`, { method: "POST", body: JSON.stringify({ action: "approve", postAs: "published" }) });
    j = await (await m(`/api/recruitment/jobs/${id}`)).json();
    ok(r.status === 200 && j.approval === "approved" && j.visibility === "published" && j.state.label === "Live", "approved and published: it's live");
    ok(j.events.some(e => e.text.startsWith("Sent back")) && j.events.some(e => e.text.startsWith("Approved")), "every step is in the job's log");
    ok((await m(`/api/recruitment/jobs/${id}`, { method: "DELETE" })).status === 400, "an approved job is closed, not deleted");
    // Closed with no applicants, an approved job can go (14 Dec)
    const spare = (await (await a("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "TWS", title: "ZZ Spare job", advert: "ZZ x", closingDate: closing, hiringManagerId: admin.id }) })).json()).id; made.jobs.push(spare);
    await db.recJob.update({ where: { id: spare }, data: { approval: "approved", status: "closed" } });
    ok((await a(`/api/recruitment/jobs/${spare}`, { method: "DELETE" })).status === 200 && !(await db.recJob.findUnique({ where: { id: spare } })), "a closed approved job with no applicants can be deleted");

    // Overview and list
    d = await (await m("/api/recruitment/overview?company=TWS")).json();
    ok(d.company === "TWS" && d.jobs.some(x => x.id === id && x.state.label === "Live") && d.counts.live >= 1, "the overview shows it live under The Workshop Stoke");
    d = await (await m("/api/recruitment/overview?company=PSG")).json();
    ok(!d.jobs.some(x => x.id === id), "…and not under Production Solutions Group");

    // A second job waits for the member's approval: it's in their Needs you
    r = await a("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "TWS", title: "ZZ Workshop carpenter", advert: "ZZ Build sets.", closingDate: closing, hiringManagerId: admin.id }) });
    const id2 = (await r.json()).id; made.jobs.push(id2);
    await a(`/api/recruitment/jobs/${id2}/approval`, { method: "POST", body: JSON.stringify({ action: "ask" }) });
    d = await (await m("/api/recruitment/overview")).json();
    ok(d.needs.some(n => n.kind === "approve_job" && n.href === `/recruitment/jobs/${id2}`), "Needs you: approve the new job");
    ok((await db.notification.count({ where: { userId: member.id, link: `/recruitment/jobs/${id2}` } })) === 1, "the named approver is told");
    ok((await a(`/api/recruitment/jobs/${id2}/approval`, { method: "POST", body: JSON.stringify({ action: "withdraw" }) })).status === 200 && (await (await a(`/api/recruitment/jobs/${id2}`)).json()).approval === "none", "the asker can withdraw it to change it");

    // Close and reopen; closed jobs drop off the current list
    ok((await m(`/api/recruitment/jobs/${id}`, { method: "PUT", body: JSON.stringify({ status: "filled" }) })).status === 200, "marked filled");
    j = await (await m(`/api/recruitment/jobs/${id}`)).json();
    ok(j.status === "filled" && j.visibility === "draft", "a filled job comes off the careers pages");
    ok(!(await (await m("/api/recruitment/jobs")).json()).jobs.some(x => x.id === id) && (await (await m("/api/recruitment/jobs?show=all")).json()).jobs.some(x => x.id === id), "current jobs leave it out; every job keeps it");
    ok((await m(`/api/recruitment/jobs/${id}`, { method: "PUT", body: JSON.stringify({ visibility: "published" }) })).status === 400, "a filled job can't be published again until reopened");

    // Templates
    r = await m("/api/recruitment/templates", { method: "POST", body: JSON.stringify({ name: "ZZ Scenic artist", body: "ZZ We're looking for…", company: "TWS" }) });
    const tid = (await r.json()).id; made.templates.push(tid);
    const form = await (await m("/api/recruitment/jobs?form=1")).json();
    ok(r.status === 200 && form.templates.some(t => t.id === tid && t.code === "TWS") && form.users.some(u => u.id === member.id) && !form.users.some(u => u.id === free.id), "a template for TWS; the form lists staff, not freelancers");
    ok((await m("/api/recruitment/templates", { method: "POST", body: JSON.stringify({ name: "ZZ" }) })).status === 400, "a template needs its text");
    ok((await m(`/api/recruitment/templates/${tid}`, { method: "DELETE" })).status === 200, "a template can be deleted");
    made.templates = [];
  } finally {
    if (made.jobs.length) await db.recJob.deleteMany({ where: { id: { in: made.jobs } } });
    if (made.templates.length) await db.recAdvertTemplate.deleteMany({ where: { id: { in: made.templates } } });
    if (made.saved) for (const c of made.saved) await db.recCompany.update({ where: { id: c.id }, data: { approverIds: c.approverIds } });
  }
});
