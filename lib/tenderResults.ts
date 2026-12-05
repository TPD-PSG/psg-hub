// Tenders and bids, stage 6 (4 Dec 2026): results, server side. Anyone on a bid can read its result;
// directors, BD and the bid lead record it (scores, price ranking, feedback, a mark per answer).
// Saving a result works out every library answer's average score again. A won tender becomes a
// BD deal (directors and BD), carrying the buyer, dates and value.
import { onlyOne } from "@/lib/onlyOne";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Bid } from "@/lib/bid";
import { visibleTenders, type TenderViewer } from "@/lib/tenders";
import { compareNumbers } from "@/lib/bidCore";
import { cleanResult, libraryScores, resultStats } from "@/lib/tenderResultsCore";

const ids = (s: string | null | undefined): number[] => { try { const v = JSON.parse(s ?? "[]"); return Array.isArray(v) ? v.filter(Number.isInteger) : []; } catch { return []; } };

/** A bid's result page: the outcome, the scores, each answer's mark and the library answers in it. */
export async function resultData(b: Bid) {
  const tenderId = b.tender.id;
  const [t, questions] = await Promise.all([
    prisma.tender.findUnique({
      where: { id: tenderId },
      select: { stage: true, outcome: true, resultAt: true, value: true, ourScore: true, winnerScore: true, priceRank: true, bidders: true, feedback: true, decisionReason: true, opportunity: { select: { id: true, title: true, stage: true } } },
    }),
    prisma.bidQuestion.findMany({ where: { tenderId }, select: { id: true, number: true, wording: true, weighting: true, score: true, scoreNote: true, libraryUsed: true, sortOrder: true } }),
  ]);
  questions.sort((x, y) => x.sortOrder - y.sortOrder || compareNumbers(x.number, y.number));
  const libIds = [...new Set(questions.flatMap(q => ids(q.libraryUsed)))];
  const lib = libIds.length ? await prisma.libraryAnswer.findMany({ where: { id: { in: libIds } }, select: { id: true, title: true, avgScore: true } }) : [];
  const libById = new Map(lib.map(l => [l.id, l]));
  // The overall mark the answers add up to, where the buyer gave weightings
  const weighted = questions.filter(q => q.score != null && q.weighting != null);
  return {
    ...t!,
    questions: questions.map(q => ({ id: q.id, number: q.number, wording: q.wording, weighting: q.weighting, score: q.score, scoreNote: q.scoreNote, library: ids(q.libraryUsed).map(id => libById.get(id)).filter(l => !!l) })),
    weightedScore: weighted.length ? Math.round(weighted.reduce((s, q) => s + (q.score as number) * (q.weighting as number) / 100, 0) * 10) / 10 : null,
    canEdit: b.canApprove, full: b.v.full,
  };
}
export type ResultData = Awaited<ReturnType<typeof resultData>>;

export async function saveResult(b: Bid, body: Record<string, unknown>) {
  const r = cleanResult(body);
  if ("error" in r) return r;
  // Our price rank against the number of bidders, using what's saved for whichever isn't being changed (round 4 audit)
  if (r.data.priceRank !== undefined || r.data.bidders !== undefined) {
    const saved = await prisma.tender.findUnique({ where: { id: b.tender.id }, select: { priceRank: true, bidders: true } });
    const rank = r.data.priceRank !== undefined ? r.data.priceRank : saved?.priceRank ?? null;
    const bidders = r.data.bidders !== undefined ? r.data.bidders : saved?.bidders ?? null;
    if (rank != null && bidders != null && rank > bidders) return { error: "Our price can't rank below the number of bidders" };
  }
  const mine = new Set((await prisma.bidQuestion.findMany({ where: { tenderId: b.tender.id }, select: { id: true } })).map(q => q.id));
  const scores = r.scores.filter(s => mine.has(s.id));
  await prisma.$transaction([
    ...(Object.keys(r.data).length ? [prisma.tender.update({ where: { id: b.tender.id }, data: r.data })] : []),
    ...scores.map(s => prisma.bidQuestion.update({ where: { id: s.id }, data: { score: s.score, scoreNote: s.scoreNote } })),
  ]);
  if (scores.length) await recomputeLibraryScores();
  return { ok: true };
}

/** Every library answer's average mark, from all the scored answers it went into. */
export async function recomputeLibraryScores() {
  const [scored, lib] = await Promise.all([
    prisma.bidQuestion.findMany({ where: { score: { not: null }, libraryUsed: { not: null } }, select: { score: true, libraryUsed: true } }),
    prisma.libraryAnswer.findMany({ select: { id: true, avgScore: true } }),
  ]);
  const avg = libraryScores(scored.map(q => ({ score: q.score, libraryUsed: ids(q.libraryUsed) })));
  const changes = lib.filter(l => (avg.get(l.id)?.avg ?? null) !== l.avgScore).map(l => prisma.libraryAnswer.update({ where: { id: l.id }, data: { avgScore: avg.get(l.id)?.avg ?? null } }));
  if (changes.length) await prisma.$transaction(changes);
  return changes.length;
}

/** A won tender becomes a BD deal (Won), with the buyer as the client if they're already one. */
export async function tenderToDeal(b: Bid) {
  // Round 4 audit: one at a time, so a double click can't make two deals
  return onlyOne(`tender-deal:${b.tender.id}`, () => tenderToDealOnce(b), () => ({ error: NextResponse.json({ error: "The deal is already being made" }, { status: 409 }) }));
}
async function tenderToDealOnce(b: Bid) {
  if (!b.v.full) return { error: NextResponse.json({ error: "Only directors and BD can make deals" }, { status: 403 }) };
  const t = await prisma.tender.findUnique({ where: { id: b.tender.id }, select: { title: true, buyer: true, value: true, summary: true, closesAt: true, contractStart: true, resultAt: true, outcome: true, leadId: true, opportunityId: true, noticeUrl: true } });
  if (!t || t.outcome !== "won") return { error: NextResponse.json({ error: "Only a won tender becomes a deal" }, { status: 400 }) };
  if (t.opportunityId) return { error: NextResponse.json({ error: "This tender is already a deal" }, { status: 400 }) };
  const buyer = t.buyer?.trim();
  const client = buyer ? (await prisma.client.findMany({ select: { id: true, name: true } })).find(c => c.name.trim().toLowerCase() === buyer.toLowerCase()) : undefined;
  const now = new Date();
  const opp = await prisma.opportunity.create({
    data: {
      title: t.title, type: "event", stage: "won", value: t.value, clientId: client?.id ?? null,
      description: [t.summary, buyer && !client ? `Buyer: ${buyer}` : null, t.noticeUrl ? `Notice: ${t.noticeUrl}` : null].filter(Boolean).join("\n\n") || null,
      closeDate: t.contractStart ?? t.resultAt ?? now, tenderDeadline: t.closesAt, leadSource: "Tender",
      ownerUserId: t.leadId ?? b.v.userId, stageChangedAt: now,
      activities: { create: { kind: "stage", text: "Won tender: made a deal from Tenders and bids", userId: b.v.userId } },
    },
    select: { id: true },
  });
  await prisma.tender.update({ where: { id: b.tender.id }, data: { opportunityId: opp.id } });
  return { id: opp.id, clientMatched: !!client };
}

/** Won and lost, and Feedback (the top of Tenders and bids): the bids this person can see. */
export async function resultsOverview(v: TenderViewer, now = new Date()) {
  const where = visibleTenders(v);
  const [tenders, worst, library] = await Promise.all([
    prisma.tender.findMany({
      where: { AND: [where, { OR: [{ stage: "result" }, { outcome: { not: null } }] }] },
      select: { id: true, title: true, buyer: true, value: true, framework: true, outcome: true, resultAt: true, ourScore: true, winnerScore: true, priceRank: true, bidders: true, feedback: true, decisionReason: true, opportunityId: true },
      orderBy: [{ resultAt: "desc" }, { id: "desc" }],
    }),
    prisma.bidQuestion.findMany({
      where: { score: { not: null }, tender: where },
      select: { id: true, number: true, wording: true, score: true, scoreNote: true, tender: { select: { id: true, title: true } } },
      orderBy: { score: "asc" }, take: 12,
    }),
    v.full ? prisma.libraryAnswer.findMany({ where: { archived: false, avgScore: { not: null } }, select: { id: true, title: true, topic: true, avgScore: true, timesUsed: true }, orderBy: { avgScore: "desc" } }) : Promise.resolve([]),
  ]);
  return { tenders, stats: resultStats(tenders, now), weakest: worst, library, full: v.full };
}
export type ResultsOverview = Awaited<ReturnType<typeof resultsOverview>>;
