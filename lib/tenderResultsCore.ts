// Tenders and bids, stage 6 (4 Dec 2026): results. Shared by the server, the pages and the tests.
// A result keeps our score, the winner's, where our price ranked, the buyer's feedback and the
// mark for each answer. Those marks feed the library: each library answer's average score is the
// average mark of the answers it went into.

export const pct = (v: unknown): number | null | typeof NaN => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10) / 10 : NaN;
};
const count = (v: unknown, max: number): number | null | typeof NaN => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : NaN;
};

export type ResultFields = { ourScore?: number | null; winnerScore?: number | null; priceRank?: number | null; bidders?: number | null; feedback?: string | null };
export type QuestionScore = { id: number; score: number | null; scoreNote: string | null };

/** Check a result from the form. Scores are 0–100 %; our price rank can't be worse than the number of bidders. */
export function cleanResult(b: Record<string, unknown>): { data: ResultFields; scores: QuestionScore[] } | { error: string } {
  const data: ResultFields = {};
  for (const k of ["ourScore", "winnerScore"] as const) {
    if (!(k in b)) continue;
    const v = pct(b[k]);
    if (Number.isNaN(v)) return { error: "Scores are a percentage, 0 to 100" };
    data[k] = v;
  }
  if ("bidders" in b) { const v = count(b.bidders, 500); if (Number.isNaN(v)) return { error: "How many bid: a whole number" }; data.bidders = v; }
  if ("priceRank" in b) { const v = count(b.priceRank, 500); if (Number.isNaN(v)) return { error: "Price ranking: 1 for the cheapest" }; data.priceRank = v; }
  if (data.priceRank != null && data.bidders != null && data.priceRank > data.bidders) return { error: "Our price can't rank below the number of bidders" };
  if ("feedback" in b) data.feedback = typeof b.feedback === "string" ? b.feedback.trim().slice(0, 20000) || null : null;
  const scores: QuestionScore[] = [];
  if (Array.isArray(b.scores)) {
    for (const raw of b.scores.slice(0, 300)) {
      const r = raw as Record<string, unknown>;
      const id = Number(r?.id);
      if (!Number.isInteger(id)) continue;
      const score = pct(r.score);
      if (Number.isNaN(score)) return { error: "Question marks are a percentage, 0 to 100" };
      scores.push({ id, score, scoreNote: typeof r.scoreNote === "string" ? r.scoreNote.trim().slice(0, 2000) || null : null });
    }
  }
  return { data, scores };
}

/** Each library answer's average mark, from the scored answers it went into. */
export function libraryScores(questions: { score: number | null; libraryUsed: number[] }[]): Map<number, { avg: number; n: number }> {
  const sums = new Map<number, { sum: number; n: number }>();
  for (const q of questions) {
    if (q.score == null) continue;
    for (const id of new Set(q.libraryUsed)) {
      const s = sums.get(id) ?? { sum: 0, n: 0 };
      s.sum += q.score; s.n++;
      sums.set(id, s);
    }
  }
  return new Map([...sums].map(([id, s]) => [id, { avg: Math.round((s.sum / s.n) * 10) / 10, n: s.n }]));
}

type ResultTender = { outcome: string | null; resultAt: string | Date | null; value: number | null; framework: boolean; ourScore: number | null; winnerScore: number | null; decisionReason?: string | null };

/** The figures at the top of Won and lost, over the last 12 months. */
export function resultStats(tenders: ResultTender[], now = new Date()) {
  const yearAgo = now.getTime() - 365 * 86400e3;
  const recent = tenders.filter(t => t.outcome && t.resultAt && new Date(t.resultAt).getTime() >= yearAgo);
  const by = (o: string) => recent.filter(t => t.outcome === o);
  const won = by("won"), lost = by("lost");
  const decided = won.length + lost.length;
  const gaps = lost.filter(t => t.ourScore != null && t.winnerScore != null).map(t => (t.winnerScore as number) - (t.ourScore as number));
  return {
    won: won.length, lost: lost.length, withdrawn: by("withdrawn").length, nogo: by("nogo").length,
    winRate: decided ? Math.round((won.length / decided) * 100) : null,
    valueWon: won.filter(t => !t.framework).reduce((s, t) => s + (t.value ?? 0), 0),
    // How far behind the winner we were, on average, when we lost
    avgGap: gaps.length ? Math.round((gaps.reduce((s, g) => s + g, 0) / gaps.length) * 10) / 10 : null,
  };
}

export const scoreTone = (s: number | null | undefined): "good" | "warn" | "bad" | undefined => (s == null ? undefined : s >= 70 ? "good" : s >= 50 ? "warn" : "bad");
