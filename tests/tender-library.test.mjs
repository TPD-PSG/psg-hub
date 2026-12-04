import { run, BASE } from "./lib.mjs";

// Tenders and bids, stage 2 (4 Dec 2026): the library. Directors and BD only; answers with review
// dates (6 months by default), case studies with photos and the "OK to name" flag, the company
// profile, bid CVs, and policies read from the compliance register.
export default () => run("tender-library", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  let entityId = null, itemId = null, dealId = null;
  try {
    const core = await import("../lib/tenderLibraryCore.ts");
    const now = new Date("2026-12-04T09:00:00Z");
    ok(core.answerStatus({ reviewedAt: "2026-07-01T00:00:00Z", reviewMonths: 6 }, now) === "current" && core.answerStatus({ reviewedAt: "2026-05-01T00:00:00Z", reviewMonths: 6 }, now) === "review", "an answer is current for 6 months after its review, then due");
    ok(core.answerStatus({ reviewedAt: null, reviewMonths: 6 }, now) === "review", "a never-reviewed answer is due");
    ok(core.reviewDue({ reviewedAt: "2026-08-31T00:00:00Z", reviewMonths: 6 }).toISOString().slice(0, 10) === "2027-02-28", "31 Aug + 6 months is 28 Feb, not March");
    ok(core.wordCount("  We plan   every event.\n") === 4, "words are counted");
    const t = core.cleanTurnover([{ year: 2024, amount: "1200000" }, { year: "2025", amount: 1500000.4 }, { year: "", amount: "" }, { year: 2024, amount: 1300000 }]);
    ok(Array.isArray(t) && t.length === 2 && t[0].year === 2025 && t[0].amount === 1500000 && t[1].amount === 1300000, "turnover: newest first, one per year, blank rows skipped");
    ok("error" in core.cleanTurnover([{ year: 25, amount: 1 }]), "turnover years must be real years");
    ok(core.isCompanyNumber("09876543") && core.isCompanyNumber("SC123456") && !core.isCompanyNumber("1234") && core.isIcoNumber("ZA123456") && !core.isIcoNumber("123456"), "company and ICO numbers are checked");

    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);
    ok((await m("/api/tenders/library")).status === 403 && (await f("/api/tenders/library")).status === 403 && (await c("/api/tenders/library")).status === 403 && [401, 307].includes((await anon("/api/tenders/library")).status), "only directors and BD open the library");
    ok((await m("/api/tenders/library/answers", { method: "POST", body: JSON.stringify({ title: "ZZLIB x", topic: "approach" }) })).status === 403, "and only they add to it");
    // A member given the BD module counts as BD
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "bd"], allProductions: false }) } });
    ok((await m("/api/tenders/library")).status === 200, "a member with BD can use it");

    // Answers
    ok((await a("/api/tenders/library/answers", { method: "POST", body: JSON.stringify({ title: "", topic: "approach" }) })).status === 400, "an answer needs a title");
    ok((await a("/api/tenders/library/answers", { method: "POST", body: JSON.stringify({ title: "ZZLIB x", topic: "nonsense" }) })).status === 400, "and a known topic");
    let r = await a("/api/tenders/library/answers", { method: "POST", body: JSON.stringify({ title: "ZZLIB Our approach to conference production", topic: "approach", text: "We plan it from the floor up for [client]." }) });
    let d = await r.json();
    const ans = d.library.answers.find(x => x.id === d.id);
    ok(r.status === 201 && ans.ownerId === admin.id && ans.reviewMonths === 6 && ans.status === "current" && ans.reviewedAt, "a new answer: owned by whoever wrote it, reviewed today, every 6 months");
    ok((await a(`/api/tenders/library/answers/${ans.id}`, { method: "PATCH", body: JSON.stringify({ reviewMonths: 60 }) })).status === 400 && (await a(`/api/tenders/library/answers/${ans.id}`, { method: "PATCH", body: JSON.stringify({ ownerId: client.id }) })).status === 400, "review every 1 to 36 months; the owner must be staff");
    await db.libraryAnswer.update({ where: { id: ans.id }, data: { reviewedAt: new Date(Date.now() - 200 * 86400e3) } });
    d = await (await a("/api/tenders/library")).json();
    ok(d.answers.find(x => x.id === ans.id).status === "review", "past its review date it shows Review due");
    const health = (await (await a("/api/tenders")).json()).outOfDate;
    ok(health >= 1, "and counts in library health on the pipeline");
    d = await (await a(`/api/tenders/library/answers/${ans.id}`, { method: "PATCH", body: JSON.stringify({ reviewed: true, text: "Updated" }) })).json();
    ok(d.answers.find(x => x.id === ans.id).status === "current" && (await (await a("/api/tenders")).json()).outOfDate === health - 1, "ticking reviewed makes it current again");
    d = await (await a(`/api/tenders/library/answers/${ans.id}`, { method: "PATCH", body: JSON.stringify({ archived: true }) })).json();
    ok(!d.answers.some(x => x.id === ans.id) && (await db.libraryAnswer.findUnique({ where: { id: ans.id } })).archived, "archiving takes it out of the library without deleting it");

    // Case studies
    const prod = await db.production.findFirst({ select: { id: true } });
    ok((await a("/api/tenders/library/cases", { method: "POST", body: JSON.stringify({ title: "ZZLIB x", startDate: "2025-07-13", endDate: "2025-07-12" }) })).status === 400, "a case study can't end before it starts");
    r = await a("/api/tenders/library/cases", { method: "POST", body: JSON.stringify({ title: "ZZLIB Riverside Festival", client: "Example Council", startDate: "2025-07-12", endDate: "2025-07-13", audience: "12000", sectors: "Festival, council, festival", productionId: prod?.id ?? "" }) });
    d = await r.json();
    const cs = d.library.cases.find(x => x.id === d.id);
    ok(r.status === 201 && cs.audience === 12000 && cs.sectors === "festival, council" && cs.okToName === false && (prod ? cs.production?.id === prod.id : true), "a case study: sectors tidied, linked to its production, not cleared to name until ticked");
    ok((await a(`/api/tenders/library/cases/${cs.id}`, { method: "PATCH", body: JSON.stringify({ productionId: 999999 }) })).status === 400, "only a real production can be linked");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    const upload = (who, url, file) => { const fd = new FormData(); fd.append("file", file); return fetch(BASE + url, { method: "POST", body: fd, headers: { cookie: who.cookie } }); };
    ok((await upload(a, `/api/tenders/library/cases/${cs.id}/file`, new File(["x"], "a.txt", { type: "text/plain" }))).status === 400, "case study photos must be pictures");
    r = await upload(a, `/api/tenders/library/cases/${cs.id}/file`, new File([png], "stage.png", { type: "image/png" }));
    d = await r.json();
    const photo = d.cases.find(x => x.id === cs.id).photos[0];
    ok(r.status === 201 && photo, "a photo is added");
    let g = await a(`/api/tenders/library/photos/${photo.id}`);
    ok(g.status === 200 && g.headers.get("content-type") === "image/png", "and shown back");
    ok((await f(`/api/tenders/library/photos/${photo.id}`)).status === 403, "but not to freelancers");
    ok((await a(`/api/tenders/library/photos/${photo.id}`, { method: "DELETE" })).status === 200 && !(await db.caseStudyPhoto.findUnique({ where: { id: photo.id } })), "a photo can be removed");

    // Documents beside the photos, and a case study started from a won BD deal
    r = await upload(a, `/api/tenders/library/cases/${cs.id}/file`, new File(["%PDF-1.4 letter"], "client-letter.pdf", { type: "application/pdf" }));
    d = await r.json();
    const doc = d.cases.find(x => x.id === cs.id).photos.find(x => x.name === "client-letter.pdf");
    ok(r.status === 201 && doc?.kind === "document" && doc.mime === "application/pdf", "a case study takes documents (PDF or Word) as well as photos");
    g = await a(`/api/tenders/library/photos/${doc.id}`);
    ok(g.status === 200 && (await g.text()).startsWith("%PDF"), "and a document opens");
    const deal = await db.opportunity.create({ data: { title: "ZZLIB Won festival deal", type: "event", stage: "won" } });
    dealId = deal.id;
    d = await (await a("/api/tenders/library")).json();
    ok(d.deals.some(x => x.id === deal.id && x.type === "event" && x.used === false), "won BD deals are offered to start a case study from");
    ok((await a("/api/tenders/library/cases", { method: "POST", body: JSON.stringify({ title: "ZZLIB x", opportunityId: 999999 }) })).status === 400, "only a real BD deal can be linked");
    r = await a("/api/tenders/library/cases", { method: "POST", body: JSON.stringify({ title: "ZZLIB From BD", opportunityId: deal.id, sectors: "event" }) });
    d = await r.json();
    ok(r.status === 201 && d.library.cases.find(x => x.id === d.id)?.opportunity?.title === "ZZLIB Won festival deal" && d.library.deals.find(x => x.id === deal.id)?.used === true, "a case study made from a deal stays linked to it");

    // CVs
    r = await a("/api/tenders/library/cvs", { method: "POST", body: JSON.stringify({ userId: member.id }) });
    d = await r.json();
    const cv = d.library.cvs.find(x => x.id === d.id);
    ok(r.status === 201 && cv.name === member.email.split("@")[0] && cv.userId === member.id, "picking a member of staff fills the CV's name");
    ok((await a("/api/tenders/library/cvs", { method: "POST", body: JSON.stringify({ name: "" }) })).status === 400, "a CV needs a name");
    ok((await upload(a, `/api/tenders/library/cvs/${cv.id}/file`, new File([png], "cv.png", { type: "image/png" }))).status === 400, "a CV file is a PDF or Word document");
    r = await upload(a, `/api/tenders/library/cvs/${cv.id}/file`, new File(["%PDF-1.4 test"], "cv.pdf", { type: "application/pdf" }));
    ok(r.status === 201 && (await r.json()).cvs.find(x => x.id === cv.id).fileName === "cv.pdf", "a CV file is attached");
    g = await a(`/api/tenders/library/cvs/${cv.id}/file`);
    ok(g.status === 200 && (await g.text()).startsWith("%PDF"), "and downloads");

    // Company profile
    const ent = await db.entity.create({ data: { name: "ZZLIB Test Company Ltd", address: "1 Test Street" } });
    entityId = ent.id;
    d = await (await a("/api/tenders/library")).json();
    let p = d.profiles.find(x => x.entityId === ent.id);
    ok(p && !p.saved && p.profile.legalName === "ZZLIB Test Company Ltd" && p.profile.registeredAddress === "1 Test Street", "a company's profile starts from what the Hub already has");
    ok((await a(`/api/tenders/library/profile/${ent.id}`, { method: "PUT", body: JSON.stringify({ companyNumber: "12" }) })).status === 400 && (await a(`/api/tenders/library/profile/${ent.id}`, { method: "PUT", body: JSON.stringify({ icoNumber: "nope" }) })).status === 400, "company and ICO numbers are checked");
    d = await (await a(`/api/tenders/library/profile/${ent.id}`, { method: "PUT", body: JSON.stringify({ legalName: "ZZLIB Test Company Ltd", companyNumber: "09 876 543", icoNumber: "za123456", website: "example.test", founded: "2015", turnover: [{ year: 2025, amount: "1500000" }, { year: "", amount: "" }] }) })).json();
    p = d.profiles.find(x => x.entityId === ent.id);
    ok(p.saved && p.profile.companyNumber === "09876543" && p.profile.icoNumber === "ZA123456" && p.profile.website === "https://example.test" && p.profile.founded === 2015 && p.profile.turnover[0].amount === 1500000, "the profile saves: numbers tidied, web address completed, turnover kept");
    ok((await m(`/api/tenders/library/profile/${ent.id}`, { method: "PUT", body: JSON.stringify({ legalName: "x" }) })).status === 200, "BD can update it too");
    ok((await f(`/api/tenders/library/profile/${ent.id}`, { method: "PUT", body: JSON.stringify({ legalName: "x" }) })).status === 403, "freelancers can't");

    // Policies and certificates come from the compliance register
    const item = await db.complianceItem.create({ data: { category: "insurance", name: "ZZLIB Public liability", expiresAt: new Date(Date.now() - 86400e3) } });
    itemId = item.id;
    d = await (await a("/api/tenders/library")).json();
    const pol = d.policies.find(x => x.id === item.id);
    ok(pol && pol.status === "expired" && pol.documents === 0, "policies and certificates are read from the register, with their status");

    // The page and its menu
    const html = await (await a("/tenders/library?tab=cases")).text();
    ok(html.includes("Answer library") && html.includes("ZZLIB Riverside Festival") && html.includes("Not cleared to name"), "the library page shows the case studies");
  } finally {
    await db.caseStudy.deleteMany({ where: { title: { startsWith: "ZZLIB" } } }).catch(() => {});
    await db.libraryAnswer.deleteMany({ where: { title: { startsWith: "ZZLIB" } } }).catch(() => {});
    await db.bidCv.deleteMany({ where: { userId: member.id } }).catch(() => {});
    if (itemId) await db.complianceItem.delete({ where: { id: itemId } }).catch(() => {});
    if (entityId) await db.entity.delete({ where: { id: entityId } }).catch(() => {});
    if (dealId) await db.opportunity.delete({ where: { id: dealId } }).catch(() => {});
  }
});
