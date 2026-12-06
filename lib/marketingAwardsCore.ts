// Marketing stage 3d-3 (6 Dec 2026): award entries and the tender marketing pack, kept free of the
// database so tests can check them. Awards are tracked with their deadline; the bot drafts an entry
// from Hub facts only (the case studies chosen, review figures, the facts typed in), the brand's
// approver checks it, and it's made into a PDF. Someone enters it on the organiser's own site: the
// Hub never submits anything. Reminders go 14, 7 and 2 days before the deadline until it's entered.
// The tender pack is a PDF of cleared photos, matching case studies and our review and follower
// figures, to go with a bid.

export const AWARD_STATUSES = [
  { key: "idea", label: "Thinking about it", color: "#9ca3af" },
  { key: "drafting", label: "Drafting", color: "#3b82f6" },
  { key: "approved", label: "Approved: ready to enter", color: "#f59e0b" },
  { key: "entered", label: "Entered", color: "#8b5cf6" },
  { key: "shortlisted", label: "Shortlisted", color: "#06b6d4" },
  { key: "won", label: "Won", color: "#10b981" },
  { key: "not_won", label: "Not this time", color: "#6b7280" },
  { key: "skipped", label: "Not entering", color: "#6b7280" },
] as const;
export const awardStatus = (k: string) => AWARD_STATUSES.find(s => s.key === k) ?? AWARD_STATUSES[0];
/** Still to be entered: reminders go for these. */
export const OPEN_AWARD = ["idea", "drafting", "approved"];
export const REMIND_DAYS = [14, 7, 2] as const;

const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/[ \t]+/g, " ").slice(0, n) : null);
const ids = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];

/** An award from the page. */
export function awardInput(b: Record<string, unknown>): { name: string; category: string | null; organiser: string | null; url: string | null; deadline: Date | null; questions: string | null; facts: string | null; caseStudyIds: number[]; notes: string | null } | { error: string } {
  const name = str(b.name, 160);
  if (!name) return { error: "Which award?" };
  let url: string | null = null;
  if (b.url) {
    try { const u = new URL(String(b.url).trim()); if (u.protocol !== "https:") throw 0; url = u.toString(); } catch { return { error: "The award's web address should start https://" }; }
  }
  let deadline: Date | null = null;
  if (b.deadline) {
    const d = new Date(String(b.deadline));
    if (isNaN(d.getTime())) return { error: "The deadline doesn't look right" };
    deadline = d;
  }
  const questions = typeof b.questions === "string" && b.questions.trim() ? b.questions.trim().slice(0, 10000) : null;
  const facts = typeof b.facts === "string" && b.facts.trim() ? b.facts.trim().slice(0, 10000) : null;
  return { name, category: str(b.category, 160), organiser: str(b.organiser, 120), url, deadline, questions, facts, caseStudyIds: ids(b.caseStudyIds).slice(0, 6), notes: str(b.notes, 1000) };
}

/** Which reminder (14, 7 or 2 days) is due now, if any, given the ones already sent. */
export function reminderDue(deadline: Date | null, status: string, sent: number[], now = new Date()): number | null {
  if (!deadline || !OPEN_AWARD.includes(status)) return null;
  const left = (deadline.getTime() - now.getTime()) / 86400e3;
  if (left < 0) return null;
  // The nearest mark passed: earlier ones missed aren't sent late
  const passed = REMIND_DAYS.filter(d => left <= d);
  if (!passed.length) return null;
  const nearest = Math.min(...passed);
  return sent.includes(nearest) ? null : nearest;
}

/** "3 days left", "Closed". */
export function deadlineLabel(deadline: Date | string | null, now = new Date()): string {
  if (!deadline) return "No deadline set";
  const left = Math.ceil((new Date(deadline).getTime() - now.getTime()) / 86400e3);
  return left < 0 ? "Closed" : left === 0 ? "Closes today" : left === 1 ? "1 day left" : `${left} days left`;
}

// ── The bot's draft entry (only when someone presses "Draft with the bot") ───────────────────────
export const ENTRY_SCHEMA = { type: "object", properties: { answers: { type: "array", items: { type: "object", properties: { question: { type: "string" }, answer: { type: "string" } }, required: ["question", "answer"], additionalProperties: false } }, gaps: { type: "array", items: { type: "string" } } }, required: ["answers", "gaps"], additionalProperties: false } as const;

export const ENTRY_SYSTEM = `You draft an award entry for a UK theatre production company, for a person to check before it's entered.
Rules:
- Use only the facts you're given (the case studies, figures and notes). Never invent names, numbers, dates, clients, quotes or results. Never name a client the facts don't name.
- Answer each of the award's questions in turn, keeping to any word limit it states. If there are no questions, write one entry of about 400 words.
- Where a question needs a fact you haven't been given, write what you can and add a short note to "gaps" saying what's missing (e.g. "Q2 asks for audience feedback figures: none given").
- British English, plain and specific. No hype words ("world-class", "revolutionary"), no hashtags, no emojis.`;

export type EntryFacts = { brand: string; voice: string | null; award: string; category: string | null; questions: string | null; caseStudies: string[]; figures: string[]; facts: string | null };

export function entryPrompt(f: EntryFacts): string {
  return [
    `Brand: ${f.brand}`, f.voice ? `Brand voice: ${f.voice}` : null,
    `Award: ${f.award}${f.category ? ` · category: ${f.category}` : ""}`,
    `The award's questions:\n"""\n${f.questions ?? "(none given: write one entry)"}\n"""`,
    f.caseStudies.length ? `Case studies:\n${f.caseStudies.map((c, i) => `--- ${i + 1} ---\n${c}`).join("\n")}` : "Case studies: none chosen",
    f.figures.length ? `Figures from the Hub:\n${f.figures.map(x => `- ${x}`).join("\n")}` : null,
    f.facts ? `Other facts from us:\n"""\n${f.facts}\n"""` : null,
    "Draft the entry.",
  ].filter(Boolean).join("\n\n");
}

export type EntryAnswer = { question: string; answer: string };
export function cleanEntry(x: unknown): { answers: EntryAnswer[]; gaps: string[] } | null {
  const v = x as { answers?: unknown; gaps?: unknown } | null;
  if (!v || !Array.isArray(v.answers)) return null;
  const answers = v.answers
    .filter((a): a is { question: string; answer: string } => !!a && typeof (a as EntryAnswer).question === "string" && typeof (a as EntryAnswer).answer === "string")
    .map(a => ({ question: a.question.trim().slice(0, 1000), answer: a.answer.trim().replace(/\n{3,}/g, "\n\n").slice(0, 8000) }))
    .filter(a => a.answer.length >= 20)
    .slice(0, 20);
  const gaps = (Array.isArray(v.gaps) ? v.gaps : []).filter((g): g is string => typeof g === "string" && !!g.trim()).map(g => g.trim().slice(0, 300)).slice(0, 10);
  return answers.length ? { answers, gaps } : null;
}

/** Read the saved entry (JSON) safely. */
export function readEntry(s: string | null): EntryAnswer[] {
  try { const v = JSON.parse(s ?? "[]"); return Array.isArray(v) ? v.filter(a => a && typeof a.question === "string" && typeof a.answer === "string") : []; } catch { return []; }
}
export function readGaps(s: string | null): string[] {
  try { const v = JSON.parse(s ?? "[]"); return Array.isArray(v) ? v.filter((g): g is string => typeof g === "string") : []; } catch { return []; }
}
export function entryInput(v: unknown): EntryAnswer[] | { error: string } {
  if (!Array.isArray(v)) return { error: "The entry should be a list of answers" };
  const out = v.map(a => ({ question: typeof a?.question === "string" ? a.question.trim().slice(0, 1000) : "", answer: typeof a?.answer === "string" ? a.answer.trim().slice(0, 8000) : "" })).filter(a => a.question || a.answer);
  if (out.length > 20) return { error: "Up to 20 answers" };
  return out;
}
export const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

// ── The tender marketing pack ────────────────────────────────────────────────────────────────────
const STOP = new Set(["the", "and", "for", "with", "services", "service", "provision", "supply", "contract", "framework", "of", "to", "a", "an", "in", "on", "lot", "council", "event", "events"]);
const wordsOf = (s: string | null | undefined) => new Set((s ?? "").toLowerCase().match(/[a-z]{3,}/g)?.filter(w => !STOP.has(w)) ?? []);

/** Case studies that match a tender best: shared words in sector tags count most, then words in
 *  what we did. Ones the client hasn't cleared still count (they're shown without the name). */
export function matchCaseStudies<C extends { id: number; title: string; sectors: string | null; whatWeDid: string | null; venue: string | null; archived?: boolean; startDate?: Date | string | null }>(tender: { title: string; summary: string | null; buyer: string | null; venue: string | null }, cases: C[], take = 4): C[] {
  const want = wordsOf(`${tender.title} ${tender.summary ?? ""} ${tender.buyer ?? ""} ${tender.venue ?? ""}`);
  const score = (c: C) => {
    let s = 0;
    for (const w of wordsOf(c.sectors)) if (want.has(w)) s += 3;
    for (const w of wordsOf(`${c.title} ${c.venue ?? ""}`)) if (want.has(w)) s += 2;
    for (const w of wordsOf(c.whatWeDid)) if (want.has(w)) s += 1;
    return s;
  };
  return cases.filter(c => !c.archived).map(c => ({ c, s: score(c), t: c.startDate ? new Date(c.startDate).getTime() : 0 })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || b.t - a.t).slice(0, take).map(x => x.c);
}

/** The figures line for the pack: Google reviews and followers, only what we have. */
export function packFigures(o: { reviews: { count: number; average: number | null }; followers: { channel: string; followers: number }[] }): string[] {
  const out: string[] = [];
  if (o.reviews.count) out.push(`${o.reviews.count} Google review${o.reviews.count === 1 ? "" : "s"}${o.reviews.average != null ? `, averaging ${o.reviews.average} out of 5` : ""}`);
  const name: Record<string, string> = { linkedin: "LinkedIn", facebook: "Facebook", instagram: "Instagram" };
  for (const f of o.followers) if (f.followers > 0) out.push(`${f.followers.toLocaleString("en-GB")} ${name[f.channel] ?? f.channel} followers`);
  return out;
}

/** Only photos the client has cleared, and only formats the PDF can carry. */
export const packPhoto = (a: { kind: string; rights: string; fileMime: string }) => a.kind === "photo" && a.rights === "cleared" && /^image\/(jpeg|png)$/.test(a.fileMime);
export const MAX_PACK_PHOTOS = 6;
export const MAX_PACK_CASES = 4;
