import { run, BASE } from "./lib.mjs";

// Tenders and bids, stage 3 (4 Dec 2026): documents from the buyer, questions, answers with a
// version history, and review (send / approve / ask for changes). No test calls Claude: the AI
// routes are only checked where they refuse before asking it.
export default () => run("bid-questions", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const ids = [];
  const since = new Date();
  try {
    const core = await import("../lib/bidCore.ts");
    const ai = await import("../lib/bidAi.ts");
    let l = core.limitState("one two three four five", 4, null);
    ok(l.words === 5 && l.over && l.pct === 1.25, "five words against a 4-word limit is over");
    l = core.limitState("abcdefghij", null, 20);
    ok(l.chars === 10 && l.pct === 0.5 && !l.over, "characters count against a character limit");
    ok(core.limitState("x", null, null).pct === null, "no limit, no bar");
    ok(core.statusAfterSave("not_started", "", "edit") === "not_started" && core.statusAfterSave("not_started", "x", "library") === "library" && core.statusAfterSave("library", "x", "edit") === "drafted" && core.statusAfterSave("ready", "x", "edit") === "drafted" && core.statusAfterSave("drafted", "x", "ai") === "drafted" && core.statusAfterSave("review", "x", "edit") === "review", "status after saving follows the brief's statuses");
    const lib = [{ title: "Health and safety management", topic: "hs", text: "Risk assessments, method statements, CDM." }, { title: "Sustainability", topic: "sustainability", text: "Carbon reporting" }];
    const ranked = core.rankLibrary({ wording: "Describe your approach to health and safety, including risk assessments.", guidance: null }, lib);
    ok(ranked.length === 1 && ranked[0].title.startsWith("Health"), "library suggestions match the question's words");
    ok(core.rankLibrary({ wording: "Please describe", guidance: null }, lib).length === 0, "a question of only filler words suggests nothing");
    const cs = { title: "Riverside Festival", client: "Example Council", venue: "Riverside Park", startDate: "2025-07-12", audience: 12000, sectors: "festival, council", whatWeDid: "Site and stage management.", results: null, okToName: false };
    const hidden = core.caseStudyText(cs);
    ok(!hidden.includes("Example Council") && !hidden.includes("Riverside Festival") && hidden.includes("a festival client") && hidden.includes("12,000") && hidden.includes("2025"), "a case study's client and event aren't named until OK to name");
    ok(core.caseStudyText({ ...cs, okToName: true }).includes("Example Council"), "and are once it's ticked");
    const read = core.cleanRead([{ number: "3.1", wording: " Describe X ", weighting: 20, wordLimit: 500, charLimit: null, guidance: "" }, { number: "3.1", wording: "describe x" }, { wording: "" }, { number: 4, wording: "Y", wordLimit: -3, weighting: 400 }]);
    ok(read.length === 2 && read[0].wording === "Describe X" && read[0].guidance === null && read[1].number === "4" && read[1].wordLimit === null && read[1].weighting === null, "what AI reads is tidied: repeats, blanks and nonsense limits dropped");
    ok(["10", "2.10", "2", "2.1"].sort(core.compareNumbers).join(" ") === "2 2.1 2.10 10", "question numbers sort naturally");
    ok(ai.DRAFT_SYSTEM.includes("Never invent") && ai.DRAFT_SYSTEM.includes("placeholder") && ai.IMPORT_PROMPT.includes("placeholder"), "the AI is told never to invent facts and to leave [placeholders]");
    const p = ai.draftPrompt({ tender: { title: "T", buyer: null, summary: null, venue: null }, question: { number: "1", wording: "W", guidance: null, wordLimit: 300, charLimit: null }, library: [], cases: ["Case study: [event: client not yet cleared to name]"], profile: null, current: "" });
    ok(p.includes("300 words") && p.includes("client not yet cleared"), "the draft prompt carries the limit and only the case study text it's given");

    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);
    let r = await a("/api/tenders", { method: "POST", body: JSON.stringify({ title: "ZZ Bid questions test", buyer: "Example Council" }) });
    const tid = (await r.json()).id; ids.push(tid);
    ok((await m(`/api/tenders/${tid}/bid`)).status === 404 && (await f(`/api/tenders/${tid}/bid`)).status === 403 && (await c(`/api/tenders/${tid}/bid`)).status === 403 && [401, 307].includes((await anon(`/api/tenders/${tid}/bid`)).status), "only people who can see the tender open its bid");
    await a(`/api/tenders/${tid}`, { method: "PATCH", body: JSON.stringify({ memberIds: [member.id] }) });
    r = await m(`/api/tenders/${tid}/bid`);
    let d = await r.json();
    ok(r.status === 200 && d.questions.length === 0 && d.canApprove === false && d.library.length === 0, "someone on the bid team opens it, but can't approve, and doesn't see the library");

    // Documents from the buyer
    const upload = (who, url, files) => { const fd = new FormData(); for (const x of files) fd.append("file", x); return fetch(BASE + url, { method: "POST", body: fd, headers: { cookie: who.cookie } }); };
    ok((await upload(m, `/api/tenders/${tid}/documents`, [new File(["x"], "a.exe", { type: "application/x-msdownload" })])).status === 400, "only documents can be uploaded");
    r = await upload(m, `/api/tenders/${tid}/documents`, [new File(["PK zip"], "Pricing schedule.zip", { type: "application/zip" }), new File(["Q1 Describe"], "ITT clarifications.txt", { type: "text/plain" })]);
    d = await r.json();
    const zip = d.documents?.find(x => x.name.endsWith(".zip")), txt = d.documents?.find(x => x.name.endsWith(".txt"));
    ok(r.status === 201 && zip && txt && txt.kind === "clarification" && zip.kind === "pricing", "documents upload together and their kind is guessed from the name");
    ok((await m(`/api/tenders/${tid}/documents/${zip.id}`, { method: "PATCH", body: JSON.stringify({ kind: "nonsense" }) })).status === 400, "a document's kind must be a known one");
    r = await m(`/api/tenders/${tid}/documents/${txt.id}`);
    ok(r.status === 200 && (await r.text()) === "Q1 Describe", "a document downloads as uploaded");
    ok((await m(`/api/tenders/${tid}/documents/read`, { method: "POST", body: JSON.stringify({ documentIds: [zip.id] }) })).status === 400, "AI won't try to read a zip");
    ok((await m(`/api/tenders/${tid}/documents/${zip.id}`, { method: "DELETE" })).status === 403, "only directors, BD and the lead delete documents");

    // Questions
    ok((await m(`/api/tenders/${tid}/questions`, { method: "POST", body: JSON.stringify({ wording: "" }) })).status === 400, "a question needs its wording");
    ok((await m(`/api/tenders/${tid}/questions`, { method: "POST", body: JSON.stringify({ wording: "x", weighting: 150 }) })).status === 400, "weighting is 0 to 100");
    ok((await m(`/api/tenders/${tid}/questions`, { method: "POST", body: JSON.stringify({ wording: "x", ownerId: client.id }) })).status === 400, "the owner must be staff");
    r = await m(`/api/tenders/${tid}/questions`, { method: "POST", body: JSON.stringify({ questions: [
      { number: "3.1", wording: "Describe your approach to health and safety.", weighting: 20, wordLimit: 5, guidance: "Name the safety lead." },
      { number: "3.2", wording: "Describe your approach to sustainability.", weighting: 10, ownerId: member.id },
    ] }) });
    d = await r.json();
    const [q1, q2] = d.questions;
    ok(r.status === 201 && d.questions.length === 2 && q1.status === "not_started" && q1.wordLimit === 5 && q2.owner?.id === member.id, "questions are added together, not started");
    ok((await m(`/api/tenders/${tid}/questions/${q1.id}/check`, { method: "POST" })).status === 400, "nothing to check until there's an answer");

    // Answers and versions
    r = await m(`/api/tenders/${tid}/questions/${q1.id}`, { method: "PATCH", body: JSON.stringify({ answer: "We plan every event safely.", source: "edit" }) });
    d = await r.json();
    let q = d.questions.find(x => x.id === q1.id);
    ok(r.status === 200 && q.status === "drafted" && q.versions === 1, "saving an answer drafts it and keeps a version");
    const libAnswer = await db.libraryAnswer.create({ data: { title: "ZZBID Safety", topic: "hs", text: "Our safety lead is [name].", ownerId: admin.id, reviewedAt: new Date() } });
    d = await (await m(`/api/tenders/${tid}/questions/${q2.id}`, { method: "PATCH", body: JSON.stringify({ answer: "Our safety lead is [name].", source: "library", libraryIds: [libAnswer.id] }) })).json();
    q = d.questions.find(x => x.id === q2.id);
    ok(q.status === "library" && q.libraryUsed.includes(libAnswer.id), "an answer from the library shows From library");
    await m(`/api/tenders/${tid}/questions/${q2.id}`, { method: "PATCH", body: JSON.stringify({ answer: "Our safety lead is [name]. Again.", source: "library", libraryIds: [libAnswer.id] }) });
    ok((await db.libraryAnswer.findUnique({ where: { id: libAnswer.id } })).timesUsed === 1, "a library answer counts as used once per question, however often it's inserted");
    d = await (await m(`/api/tenders/${tid}/questions/${q1.id}`)).json();
    ok(d.versions?.length === 1 && d.versions[0].note === "Edited" && d.versions[0].savedBy?.id === member.id, "the history says who saved what");

    // Review
    ok((await m(`/api/tenders/${tid}/questions/${q1.id}/review`, { method: "POST", body: JSON.stringify({ action: "approve" }) })).status === 403, "someone on the team can't approve");
    ok((await m(`/api/tenders/${tid}/questions/${q1.id}/review`, { method: "POST", body: JSON.stringify({ action: "send", reviewerId: client.id }) })).status === 400, "the reviewer must be staff");
    d = await (await m(`/api/tenders/${tid}/questions/${q1.id}/review`, { method: "POST", body: JSON.stringify({ action: "send" }) })).json();
    q = d.questions.find(x => x.id === q1.id);
    ok(q.status === "review" && q.reviewer?.id === admin.id, "sending for review goes to the bid lead by default");
    ok(await db.notification.count({ where: { userId: admin.id, createdAt: { gte: since }, link: { startsWith: `/tenders/${tid}` } } }) === 1, "and the reviewer is told");
    ok((await a(`/api/tenders/${tid}/questions/${q1.id}/review`, { method: "POST", body: JSON.stringify({ action: "comment", note: "" }) })).status === 400, "asking for changes needs a note");
    d = await (await a(`/api/tenders/${tid}/questions/${q1.id}/review`, { method: "POST", body: JSON.stringify({ action: "comment", note: "Name the safety lead." }) })).json();
    q = d.questions.find(x => x.id === q1.id);
    ok(q.status === "drafted" && q.reviewNote === "Name the safety lead." && await db.notification.count({ where: { userId: member.id, createdAt: { gte: since }, link: { startsWith: `/tenders/${tid}` } } }) === 1, "changes asked for go back to the writer with the note");
    d = await (await a(`/api/tenders/${tid}/questions/${q1.id}/review`, { method: "POST", body: JSON.stringify({ action: "approve" }) })).json();
    q = d.questions.find(x => x.id === q1.id);
    ok(q.status === "ready" && q.approvedBy?.id === admin.id && q.reviewNote === null && q.versions === 2, "the lead approves it: Ready, with an Approved version");
    ok((await a(`/api/tenders/${tid}/questions/${q1.id}/draft`, { method: "POST", body: JSON.stringify({}) })).status === 400, "AI won't redraft an approved answer");
    d = await (await m(`/api/tenders/${tid}/questions/${q1.id}`, { method: "PATCH", body: JSON.stringify({ answer: "We plan every event safely. Changed.", source: "edit" }) })).json();
    q = d.questions.find(x => x.id === q1.id);
    ok(q.status === "drafted" && !q.approvedBy, "changing an approved answer takes the approval away");
    await a(`/api/tenders/${tid}/questions/${q1.id}/review`, { method: "POST", body: JSON.stringify({ action: "approve" }) });
    d = await (await m(`/api/tenders/${tid}/questions/${q1.id}`, { method: "PATCH", body: JSON.stringify({ wording: "Describe your approach to health, safety and welfare." }) })).json();
    q = d.questions.find(x => x.id === q1.id);
    ok(q.status !== "ready", "so does changing the question's wording");

    // Deleting
    ok((await m(`/api/tenders/${tid}/questions/${q2.id}`, { method: "DELETE" })).status === 403, "someone on the team can't delete a question");
    d = await (await a(`/api/tenders/${tid}/questions/${q2.id}`, { method: "DELETE" })).json();
    ok(d.questions.length === 1 && (await db.bidAnswerVersion.count({ where: { questionId: q2.id } })) === 0, "the lead deletes it, with its history");
    const other = await (await a("/api/tenders", { method: "POST", body: JSON.stringify({ title: "ZZ Bid questions other" }) })).json(); ids.push(other.id);
    ok((await a(`/api/tenders/${other.id}/questions/${q1.id}`, { method: "PATCH", body: JSON.stringify({ answer: "x" }) })).status === 404, "a question can only be reached through its own tender");

    // Import from an old bid: library only, and nothing without a file
    ok((await m("/api/tenders/library/import")).status === 403, "only directors and BD import old bids");
    ok((await upload(a, "/api/tenders/library/import", [new File(["x"], "old.txt", { type: "text/plain" })])).status === 400, "an old bid must be a PDF or Word document");
  } finally {
    await db.notification.deleteMany({ where: { createdAt: { gte: since }, link: { startsWith: "/tenders/" } } }).catch(() => {});
    await db.tender.deleteMany({ where: { OR: [{ id: { in: ids } }, { title: { startsWith: "ZZ Bid questions" } }] } }).catch(() => {});
    await db.libraryAnswer.deleteMany({ where: { title: { startsWith: "ZZBID" } } }).catch(() => {});
  }
});
