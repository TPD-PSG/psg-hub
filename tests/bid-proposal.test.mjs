import { run, BASE } from "./lib.mjs";

// Tenders and bids, stage 5 (4 Dec 2026): the proposal. The starting outline, sections that pull
// live from Questions, the library, CVs and the compliance register (clients only named once
// they've said OK; expired certificates left out), reordering with the cover kept first, pictures,
// placeholders counted, and every PDF downloaded kept as a version. No test calls Claude: the
// executive-summary draft is only checked where it refuses.
export default () => run("bid-proposal", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const ids = [];
  try {
    const core = await import("../lib/proposalCore.ts");
    ok(core.titleFromQuestion("3.2 Describe your approach to crowd management at the festival. Include staffing.") === "Your approach to crowd management at the festival", "a question becomes a short heading");
    ok(core.titleFromQuestion("Explain how you will manage noise") === "How you will manage noise", "\"Explain how you…\" reads as \"How you…\"");
    const bs = core.blocks("## Head\nLine one\nline two\n\n- a\n• b\n\nLast");
    ok(JSON.stringify(bs) === JSON.stringify([{ t: "h", text: "Head" }, { t: "p", text: "Line one line two" }, { t: "li", text: "a" }, { t: "li", text: "b" }, { t: "p", text: "Last" }]), "text splits into headings, paragraphs and bullets");
    ok(core.placeholders("We ran [number] events for [client]. [x]").length === 3 && core.placeholders("No gaps").length === 0, "placeholders are counted");
    ok(JSON.stringify(core.numbering([{ kind: "cover" }, { kind: "summary" }, { kind: "text" }])) === JSON.stringify([null, "01", "02"]), "sections are numbered after the cover");
    const ai = await import("../lib/bidAi.ts");
    ok(ai.SUMMARY_SYSTEM.includes("Never invent facts") && ai.SUMMARY_SYSTEM.includes("square brackets"), "the AI summary is told never to invent facts and to leave placeholders");

    // The library and register it pulls from
    const cs1 = await db.caseStudy.create({ data: { title: "ZZBP Riverside Festival", client: "ZZBP Example Council", venue: "Riverside Park", sectors: "festival", whatWeDid: "We ran the whole site.", okToName: true } });
    const cs2 = await db.caseStudy.create({ data: { title: "ZZBP Secret Gala", client: "ZZBP Hidden Client", sectors: "gala", whatWeDid: "We built the stage.", okToName: false } });
    const cv = await db.bidCv.create({ data: { name: "ZZBP Alex Example", role: "Production manager", summary: "Twenty years running outdoor events.", qualifications: "NEBOSH" } });
    const lib = await db.libraryAnswer.create({ data: { title: "ZZBP Sustainability", topic: "sustainability", text: "We cut waste on every event." } });
    const day = 86400e3;
    await db.complianceItem.createMany({ data: [
      { category: "insurance", name: "ZZBP Public liability", cover: "£10m", expiresAt: new Date(Date.now() + 100 * day) },
      { category: "accreditation", name: "ZZBP Lapsed scheme", expiresAt: new Date(Date.now() - 2 * day) },
    ] });

    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);
    const tid = (await (await a("/api/tenders", { method: "POST", body: JSON.stringify({ title: "ZZ Bid proposal test", buyer: "Example Council" }) })).json()).id; ids.push(tid);
    const other = (await (await a("/api/tenders", { method: "POST", body: JSON.stringify({ title: "ZZ Bid proposal other" }) })).json()).id; ids.push(other);
    ok((await m(`/api/tenders/${tid}/proposal`)).status === 404 && (await f(`/api/tenders/${tid}/proposal`)).status === 403 && (await c(`/api/tenders/${tid}/proposal`)).status === 403 && [401, 307].includes((await anon(`/api/tenders/${tid}/proposal`)).status), "only people who can see the tender open its proposal");
    await a(`/api/tenders/${tid}`, { method: "PATCH", body: JSON.stringify({ memberIds: [member.id] }) });
    const q1 = await db.bidQuestion.create({ data: { tenderId: tid, number: "1", wording: "Describe your approach to site safety.", answer: "We plan for [number] stewards.", status: "drafted", sortOrder: 0 } });
    const q2 = await db.bidQuestion.create({ data: { tenderId: tid, number: "2", wording: "Explain how you will manage noise.", answer: "", sortOrder: 1 } });
    const qOther = await db.bidQuestion.create({ data: { tenderId: other, number: "1", wording: "Elsewhere", answer: "Not ours" } });

    // The starting outline
    let d = await (await m(`/api/tenders/${tid}/proposal`)).json();
    ok(Array.isArray(d.sections) && d.sections.length === 0, "a new bid has no proposal yet");
    let res = await m(`/api/tenders/${tid}/proposal`, { method: "POST", body: JSON.stringify({ start: true }) });
    d = await res.json();
    const kinds = d.sections.map(s => s.kind);
    ok(res.status === 201 && JSON.stringify(kinds) === JSON.stringify(["cover", "summary", "about", "question", "question", "team", "cases", "policies", "price"]), "the starting outline: cover, summary, about us, a section per question, team, case studies, policies, price");
    ok((await m(`/api/tenders/${tid}/proposal`, { method: "POST", body: JSON.stringify({ start: true }) })).status === 400, "the outline is only started once");
    const sec = kind => d.sections.find(s => s.kind === kind);
    ok(sec("cover").title === "ZZ Bid proposal test" && sec("cover").subtitle === "Prepared for Example Council", "the cover has the tender and the buyer");
    const qs = d.sections.filter(s => s.kind === "question");
    ok(qs[0].title === "Your approach to site safety" && qs[0].source === "From Question 1" && qs[0].body === "We plan for [number] stewards." && qs[0].warn === "This answer isn't approved yet", "a question section shows the live answer and says it isn't approved");
    ok(qs[1].warn === "This question hasn't been answered yet", "an unanswered question is flagged");
    ok(d.sections.reduce((n, s) => n + s.placeholders, 0) >= 1 && qs[0].placeholders === 1, "placeholders are counted per section");
    const pol = sec("policies").body;
    ok(pol.includes("ZZBP Public liability: £10m") && !pol.includes("ZZBP Lapsed scheme"), "policies list in-date items from the register and leave out expired ones");

    // Live: an answer changed in Questions changes the proposal
    await db.bidQuestion.update({ where: { id: q1.id }, data: { answer: "We plan for 40 stewards.", status: "ready" } });
    d = await (await m(`/api/tenders/${tid}/proposal`)).json();
    ok(d.sections.find(s => s.id === qs[0].id).body === "We plan for 40 stewards." && !d.sections.find(s => s.id === qs[0].id).warn, "answers changed in Questions change the proposal too");

    // Editing sections
    const surl = s => `/api/tenders/${tid}/proposal/sections/${s.id}`;
    ok((await m(surl(sec("summary")), { method: "PATCH", body: JSON.stringify({ title: "  " }) })).status === 400, "a section needs a heading");
    d = await (await m(surl(sec("summary")), { method: "PATCH", body: JSON.stringify({ text: "We will deliver [event name] safely." }) })).json();
    ok(sec("summary").body === "We will deliver [event name] safely." && sec("summary").placeholders === 1, "the summary is written for this bid");
    ok((await m(surl(qs[0]), { method: "PATCH", body: JSON.stringify({ questionId: qOther.id }) })).status === 400, "a section can only answer this bid's questions");
    d = await (await m(surl(sec("cases")), { method: "PATCH", body: JSON.stringify({ caseIds: [cs1.id, cs2.id, 999999] }) })).json();
    const cases = sec("cases");
    ok(JSON.stringify(cases.caseIds) === JSON.stringify([cs1.id, cs2.id]) && cases.source === "2 picked from library", "case studies are picked from the library (unknown ones dropped)");
    ok(cases.body.includes("ZZBP Example Council") && !cases.body.includes("ZZBP Hidden Client") && !cases.body.includes("ZZBP Secret Gala") && cases.body.includes("[event: client not yet cleared to name]"), "a client is only named once they've said OK");
    d = await (await m(surl(sec("team")), { method: "PATCH", body: JSON.stringify({ cvIds: [cv.id] }) })).json();
    ok(sec("team").body.includes("## ZZBP Alex Example, Production manager") && sec("team").body.includes("Qualifications: NEBOSH"), "the team section pulls from the CVs");
    res = await m(`/api/tenders/${tid}/proposal`, { method: "POST", body: JSON.stringify({ kind: "library", libraryAnswerId: lib.id, title: "Sustainability" }) });
    d = await res.json();
    const libSec = d.sections.find(s => s.id === d.id);
    ok(res.status === 201 && libSec.body === "We cut waste on every event." && libSec.source === "From library" && d.sections.at(-1).id === d.id, "a library answer can be added as a section, at the end");
    ok((await m(`/api/tenders/${tid}/proposal`, { method: "POST", body: JSON.stringify({ kind: "cover" }) })).status === 400 && (await m(`/api/tenders/${tid}/proposal`, { method: "POST", body: JSON.stringify({ kind: "nope" }) })).status === 400, "only one cover, and only known kinds");

    // Reordering: the cover stays first
    const order = d.sections.map(s => s.id).reverse();
    d = await (await m(`/api/tenders/${tid}/proposal`, { method: "PUT", body: JSON.stringify({ order }) })).json();
    ok(d.sections[0].kind === "cover" && d.sections[1].id === libSec.id, "sections reorder, with the cover kept first");
    ok((await m(`/api/tenders/${tid}/proposal`, { method: "PUT", body: JSON.stringify({ order: order.slice(1) }) })).status === 409, "an out-of-date order is refused");

    // Pictures
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    const upload = (who, url, file) => { const fd = new FormData(); fd.append("file", file); return fetch(BASE + url, { method: "POST", body: fd, headers: { cookie: who.cookie } }); };
    ok((await upload(m, `${surl(libSec)}/image`, new File(["GIF89a"], "x.gif", { type: "image/gif" }))).status === 400, "only PNG or JPEG pictures");
    res = await upload(m, `${surl(libSec)}/image`, new File([png], "plan.png", { type: "image/png" }));
    d = await res.json();
    ok(res.status === 200 && d.sections.find(s => s.id === libSec.id).image?.name === "plan.png", "a section takes a picture");
    res = await m(`${surl(libSec)}/image`);
    ok(res.status === 200 && Buffer.from(await res.arrayBuffer()).equals(png), "the picture comes back");
    ok((await m(`/api/tenders/${other}/proposal/sections/${libSec.id}/image`)).status === 404 || (await m(`/api/tenders/${other}/proposal/sections/${libSec.id}/image`)).status === 403, "a section can only be reached through its own tender");
    d = await (await m(`${surl(libSec)}/image`, { method: "DELETE" })).json();
    ok(!d.sections.find(s => s.id === libSec.id).image, "the picture can be taken off");

    // Saved PDFs
    ok((await upload(m, `/api/tenders/${tid}/proposal/versions`, new File(["hello"], "x.pdf", { type: "application/pdf" }))).status === 400, "only real PDFs are kept");
    const pdf = Buffer.from("%PDF-1.4\n%test\n");
    res = await upload(m, `/api/tenders/${tid}/proposal/versions`, new File([pdf], "Proposal - ZZ.pdf", { type: "application/pdf" }));
    d = await res.json();
    const v = d.versions[0];
    ok(res.status === 201 && d.versions.length === 1 && v.name === "Proposal - ZZ.pdf" && v.createdBy?.id === member.id, "each PDF downloaded is kept as a version, with who made it");
    res = await m(`/api/tenders/${tid}/proposal/versions/${v.id}`);
    ok(res.status === 200 && Buffer.from(await res.arrayBuffer()).equals(pdf), "a saved PDF downloads");
    ok((await m(`/api/tenders/${tid}/proposal/versions/${v.id}`, { method: "DELETE" })).status === 403, "someone on the team can't delete a saved PDF");

    // AI summary refusals (no Claude call), and taking sections out
    ok((await m(`/api/tenders/${other}/proposal/summary`, { method: "POST", body: "{}" })).status === 404, "the AI summary is only for bids you can see");
    await db.tenderMember.create({ data: { tenderId: other, userId: member.id } }).catch(() => {});
    await db.bidQuestion.delete({ where: { id: qOther.id } });
    ok((await m(`/api/tenders/${other}/proposal/summary`, { method: "POST", body: "{}" })).status === 400, "with nothing to summarise, AI isn't asked");
    d = await (await m(surl(qs[1]), { method: "DELETE" })).json();
    ok(!d.sections.some(s => s.id === qs[1].id) && (await db.bidQuestion.count({ where: { id: q2.id } })) === 1, "taking a section out leaves its question alone");
    await db.bidQuestion.delete({ where: { id: q1.id } });
    d = await (await m(`/api/tenders/${tid}/proposal`)).json();
    ok(d.sections.find(s => s.id === qs[0].id)?.warn === "Pick the question this section answers", "a deleted question leaves the section asking for one");
    d = await (await a(`/api/tenders/${tid}/proposal/versions/${v.id}`, { method: "DELETE" })).json();
    ok(d.versions.length === 0, "the lead deletes a saved PDF");
  } finally {
    await db.tender.deleteMany({ where: { OR: [{ id: { in: ids } }, { title: { startsWith: "ZZ Bid proposal" } }] } }).catch(() => {});
    await db.caseStudy.deleteMany({ where: { title: { startsWith: "ZZBP" } } }).catch(() => {});
    await db.bidCv.deleteMany({ where: { name: { startsWith: "ZZBP" } } }).catch(() => {});
    await db.libraryAnswer.deleteMany({ where: { title: { startsWith: "ZZBP" } } }).catch(() => {});
    await db.complianceItem.deleteMany({ where: { name: { startsWith: "ZZBP" } } }).catch(() => {});
  }
});
