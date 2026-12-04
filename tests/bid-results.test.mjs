import { run } from "./lib.mjs";

// Tenders and bids, stage 6 (4 Dec 2026): results. Directors, BD and the bid lead record our score,
// the winner's, the price ranking, feedback and a mark per answer; the marks set each library
// answer's average score; Won and lost shows the 12-month figures; a won tender becomes a BD deal.
export default () => run("bid-results", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const ids = [];
  let dealId = null;
  try {
    const core = await import("../lib/tenderResultsCore.ts");
    let r = core.cleanResult({ ourScore: "72.55", winnerScore: 80, priceRank: 2, bidders: 5, feedback: "  Good  ", scores: [{ id: 1, score: "60", scoreNote: "" }] });
    ok(!r.error && r.data.ourScore === 72.6 && r.data.feedback === "Good" && r.scores[0].score === 60 && r.scores[0].scoreNote === null, "a result is cleaned up");
    ok(core.cleanResult({ ourScore: 120 }).error && core.cleanResult({ priceRank: 6, bidders: 5 }).error && core.cleanResult({ bidders: 1.5 }).error && core.cleanResult({ scores: [{ id: 1, score: -1 }] }).error, "scores are 0 to 100, and our price can't rank below the number of bidders");
    ok(core.cleanResult({ ourScore: "" }).data.ourScore === null, "a score can be cleared");
    const avg = core.libraryScores([{ score: 80, libraryUsed: [1, 2] }, { score: 60, libraryUsed: [1, 1] }, { score: null, libraryUsed: [2] }]);
    ok(avg.get(1).avg === 70 && avg.get(1).n === 2 && avg.get(2).avg === 80 && !avg.has(3), "a library answer's average comes from the marked answers it went into");
    const now = new Date("2026-12-04T12:00:00Z");
    const st = core.resultStats([
      { outcome: "won", resultAt: "2026-10-01", value: 100000, framework: false, ourScore: 85, winnerScore: 85 },
      { outcome: "won", resultAt: "2026-09-01", value: 900000, framework: true, ourScore: null, winnerScore: null },
      { outcome: "lost", resultAt: "2026-08-01", value: 50000, framework: false, ourScore: 60, winnerScore: 70 },
      { outcome: "lost", resultAt: "2024-01-01", value: 1, framework: false, ourScore: 10, winnerScore: 90 },
      { outcome: "nogo", resultAt: "2026-11-01", value: null, framework: false, ourScore: null, winnerScore: null },
    ], now);
    ok(st.won === 2 && st.lost === 1 && st.winRate === 67 && st.valueWon === 100000 && st.avgGap === 10 && st.nogo === 1, "12-month figures: win rate, value won (no frameworks), how far behind when we lost");

    const lib = await db.libraryAnswer.create({ data: { title: "ZZBR Safety answer", topic: "hs", text: "We plan safely." } });
    const lib2 = await db.libraryAnswer.create({ data: { title: "ZZBR Unused answer", topic: "other", text: "x" } });
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);
    const tid = (await (await a("/api/tenders", { method: "POST", body: JSON.stringify({ title: "ZZ Bid results test", buyer: "ZZBR Example Council", value: 120000 }) })).json()).id; ids.push(tid);
    const q1 = await db.bidQuestion.create({ data: { tenderId: tid, number: "1", wording: "Safety?", weighting: 60, answer: "x", libraryUsed: JSON.stringify([lib.id]) } });
    const q2 = await db.bidQuestion.create({ data: { tenderId: tid, number: "2", wording: "Noise?", weighting: 40, answer: "y" } });
    ok((await m(`/api/tenders/${tid}/result`)).status === 404 && (await f(`/api/tenders/${tid}/result`)).status === 403 && (await c(`/api/tenders/${tid}/result`)).status === 403 && [401, 307].includes((await anon(`/api/tenders/${tid}/result`)).status), "only people who can see the tender read its result");
    await a(`/api/tenders/${tid}`, { method: "PATCH", body: JSON.stringify({ memberIds: [member.id] }) });
    let d = await (await m(`/api/tenders/${tid}/result`)).json();
    ok(d.questions.length === 2 && d.questions[0].library[0]?.title === "ZZBR Safety answer" && d.canEdit === false, "the team sees each question with the library answers in it, but can't record the result");
    ok((await m(`/api/tenders/${tid}/result`, { method: "PUT", body: JSON.stringify({ ourScore: 50 }) })).status === 403, "someone on the team can't record the result");
    ok((await a(`/api/tenders/${tid}/result`, { method: "PUT", body: JSON.stringify({ ourScore: 150 }) })).status === 400, "a bad score is refused");
    ok((await a(`/api/tenders/${tid}/result/deal`, { method: "POST" })).status === 400, "only a won tender becomes a deal");

    // The lead records it
    await a(`/api/tenders/${tid}`, { method: "PATCH", body: JSON.stringify({ leadId: member.id }) });
    await a(`/api/tenders/${tid}`, { method: "PATCH", body: JSON.stringify({ stage: "result", outcome: "won" }) });
    let res = await m(`/api/tenders/${tid}/result`, { method: "PUT", body: JSON.stringify({ ourScore: 78, winnerScore: 78, priceRank: 2, bidders: 4, feedback: "Strong on safety.", scores: [{ id: q1.id, score: 90, scoreNote: "Excellent" }, { id: q2.id, score: 60 }, { id: 999999, score: 10 }] }) });
    d = await res.json();
    ok(res.status === 200 && d.ourScore === 78 && d.priceRank === 2 && d.feedback === "Strong on safety." && d.questions[0].score === 90 && d.questions[0].scoreNote === "Excellent", "the bid lead records the scores, price ranking, feedback and marks");
    ok(d.weightedScore === 78, "the marks add up by weighting");
    ok((await db.libraryAnswer.findUnique({ where: { id: lib.id } })).avgScore === 90 && (await db.libraryAnswer.findUnique({ where: { id: lib2.id } })).avgScore === null, "a result updates the library scores");
    ok(d.questions[0].library[0].avgScore === 90, "the result shows each library answer's average");

    // A second bid that used the same library answer
    const tid2 = (await (await a("/api/tenders", { method: "POST", body: JSON.stringify({ title: "ZZ Bid results second" }) })).json()).id; ids.push(tid2);
    const q3 = await db.bidQuestion.create({ data: { tenderId: tid2, number: "1", wording: "Safety again?", answer: "x", libraryUsed: JSON.stringify([lib.id]) } });
    await a(`/api/tenders/${tid2}`, { method: "PATCH", body: JSON.stringify({ stage: "result", outcome: "lost" }) });
    await a(`/api/tenders/${tid2}/result`, { method: "PUT", body: JSON.stringify({ ourScore: 55, winnerScore: 75, scores: [{ id: q3.id, score: 50 }] }) });
    ok((await db.libraryAnswer.findUnique({ where: { id: lib.id } })).avgScore === 70, "the average covers every bid it was used in");

    // Won and lost, and Feedback
    d = await (await a("/api/tenders/results")).json();
    const mine = d.tenders.filter(t => ids.includes(t.id));
    ok(mine.length === 2 && d.stats.won >= 1 && d.stats.lost >= 1 && d.library.some(l => l.id === lib.id && l.avgScore === 70), "Won and lost lists the results, with the library answers by score");
    ok(d.weakest.some(q => q.id === q3.id), "the lowest-marked answers are listed");
    const dm = await (await m("/api/tenders/results")).json();
    ok(dm.tenders.some(t => t.id === tid) && !dm.tenders.some(t => t.id === tid2) && dm.library.length === 0 && !dm.weakest.some(q => q.id === q3.id), "the team only sees results for their own bids, and not the library scores");
    ok((await f("/api/tenders/results")).status === 403, "freelancers don't see results");

    // A won tender becomes a BD deal
    ok((await m(`/api/tenders/${tid}/result/deal`, { method: "POST" })).status === 403, "only directors and BD make deals");
    const cl = await db.client.create({ data: { name: "ZZBR Example Council", type: "council" } });
    res = await a(`/api/tenders/${tid}/result/deal`, { method: "POST" });
    d = await res.json();
    dealId = d.dealId;
    const opp = await db.opportunity.findUnique({ where: { id: dealId } });
    ok(res.status === 201 && d.opportunity?.id === dealId && opp.stage === "won" && opp.value === 120000 && opp.clientId === cl.id && opp.leadSource === "Tender" && opp.ownerUserId === member.id, "a won tender becomes a Won BD deal with its value, the buyer's client record and the bid lead as owner");
    ok((await a(`/api/tenders/${tid}/result/deal`, { method: "POST" })).status === 400, "it only becomes a deal once");

    // Deleting a tender takes its marks out of the library's averages
    await a(`/api/tenders/${tid2}`, { method: "DELETE" });
    ok((await db.libraryAnswer.findUnique({ where: { id: lib.id } })).avgScore === 90, "deleting a tender takes its marks out of the averages");
  } finally {
    await db.tender.deleteMany({ where: { OR: [{ id: { in: ids } }, { title: { startsWith: "ZZ Bid results" } }] } }).catch(() => {});
    if (dealId) await db.opportunity.delete({ where: { id: dealId } }).catch(() => {});
    await db.client.deleteMany({ where: { name: { startsWith: "ZZBR" } } }).catch(() => {});
    await db.libraryAnswer.deleteMany({ where: { title: { startsWith: "ZZBR" } } }).catch(() => {});
  }
});
