// Apps development stage 11 (16 Dec 2026): Ask Claude. The Hub sends Claude one app's roadmap, work, bugs and links
// (or the dev schedule, or one idea) and gets back suggestions. Nothing changes until someone who can act in the
// apps adds them; each added one is recorded as from Claude, approved by that person.
// Its own key: APPS_ANTHROPIC_API_KEY (Railway Variables). Without it the panel says it's switched off.
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/prisma";
import { ClaudeOutputError, extractJson } from "@/lib/claude";
import { addRoadmapItem, addWork, setBlock, type DevActor } from "@/lib/devApps";
import { mondayOf, parseWorkItem } from "@/lib/devAppsCore";
import { canManageApps } from "@/lib/permissions";
import { allLinks, updateIdea } from "@/lib/devIdeas";
import { sidesFor } from "@/lib/devIdeasCore";
import { deliver } from "@/lib/notifyPrefs";
import { appsHome, appsViewers } from "@/lib/appsAlerts";
import {
  ANSWER_SCHEMA, ASK_CLAUDE_CAP_PENCE, ASK_CLAUDE_MODEL, ASK_CLAUDE_WARN_AT, appContext, canAdd, costPence, ideaContext, isAdded,
  monthStart, parseSuggestions, poundsText, scheduleContext, spendView, systemPrompt,
  type ClaudeRunView, type ClaudeScope, type SpendView, type Suggestion,
} from "@/lib/devClaudeCore";

export const askClaudeOn = () => !!process.env.APPS_ANTHROPIC_API_KEY;
let client: Anthropic | null = null;
const appsClient = () => (client ??= new Anthropic({ apiKey: process.env.APPS_ANTHROPIC_API_KEY }));

export async function spendNow(): Promise<SpendView> {
  const r = await prisma.devClaudeRun.aggregate({ where: { createdAt: { gte: monthStart() } }, _sum: { costPence: true } });
  return spendView(r._sum.costPence ?? 0, askClaudeOn());
}

type RunRow = Awaited<ReturnType<typeof prisma.devClaudeRun.findFirstOrThrow<{ include: { app: { select: { key: true } } } }>>>;
function readSuggestions(raw: string): Suggestion[] {
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
}
const toRun = (r: RunRow): ClaudeRunView => ({
  id: r.id, scope: (["app", "schedule", "idea"].includes(r.scope) ? r.scope : "app") as ClaudeScope, appKey: r.app?.key ?? null, ideaId: r.ideaId,
  question: r.question, answer: r.answer, suggestions: readSuggestions(r.suggestions),
  status: (["open", "done", "discarded", "failed"].includes(r.status) ? r.status : "open") as ClaudeRunView["status"],
  error: r.error, costPence: r.costPence, who: r.userName, decidedBy: r.decidedBy, decidedAt: r.decidedAt?.toISOString() ?? null, at: r.createdAt.toISOString(),
});
const RUN_INCLUDE = { app: { select: { key: true } } } as const;

/** The last questions asked here (an app, the dev schedule, or one idea). */
export async function runsFor(where: { scope: ClaudeScope; appId?: number; ideaId?: number }, take = 10): Promise<ClaudeRunView[]> {
  const rows = await prisma.devClaudeRun.findMany({ where: { scope: where.scope, ...(where.appId ? { appId: where.appId } : {}), ...(where.ideaId ? { ideaId: where.ideaId } : {}) }, include: RUN_INCLUDE, orderBy: { id: "desc" }, take });
  return rows.map(toRun);
}
export async function getRun(id: number) {
  const r = await prisma.devClaudeRun.findUnique({ where: { id }, include: RUN_INCLUDE });
  return r ? toRun(r) : null;
}

// ── Gathering what Claude sees ──────────────────────────────────────────────────────────────────────────────
async function appData(appId: number) {
  const app = await prisma.devApp.findUniqueOrThrow({ where: { id: appId } });
  const [roadmap, work, reports, links] = await Promise.all([
    prisma.devRoadmapItem.findMany({ where: { appId }, orderBy: [{ column: "asc" }, { sortOrder: "asc" }], take: 200 }),
    prisma.devWorkItem.findMany({ where: { appId }, orderBy: [{ updatedAt: "desc" }], take: 150 }),
    prisma.devReport.findMany({ where: { appId, status: { in: ["new", "open"] } }, orderBy: [{ urgent: "desc" }, { createdAt: "desc" }], take: 30 }),
    allLinks(),
  ]);
  const apps = new Map((await prisma.devApp.findMany({ select: { key: true, name: true } })).map(a => [a.key, a.name]));
  return appContext({
    app: { key: app.key, name: app.name, tagline: app.tagline, whatItDoes: app.whatItDoes, whoUses: app.whoUses, money: app.money, stage: app.stage, target: app.target },
    roadmap: roadmap.map(r => ({ id: r.id, column: r.column, title: r.title, note: r.note })),
    work: work.map(w => ({ id: w.id, title: w.title, status: w.status, stageNo: w.stageNo, stageOf: w.stageOf, plannedWeek: w.plannedWeek ? w.plannedWeek.toISOString().slice(0, 10) : null, estimateWeeks: w.estimateWeeks, actualWeeks: w.actualWeeks, roadmapItemId: w.roadmapItemId })),
    reports: reports.map(r => ({ kind: r.kind, title: r.title, urgent: r.urgent, body: r.body })),
    links: sidesFor(app.key, links).map(l => ({ name: apps.get(l.other) ?? l.other, dir: l.dir, note: l.note })),
  });
}

async function scheduleData(fromWeek: string) {
  const weeks = Array.from({ length: 8 }, (_, i) => mondayOf(new Date(Date.parse(`${fromWeek}T00:00:00Z`) + i * 7 * 864e5)));
  const last = weeks[weeks.length - 1];
  const [blocks, closed, notices, apps] = await Promise.all([
    prisma.devScheduleBlock.findMany({ where: { weekStart: { gte: weeks[0], lte: last } }, include: { app: { select: { key: true } } } }),
    prisma.devClosedWeek.findMany({ where: { weekStart: { gte: weeks[0], lte: last } } }),
    prisma.hubNotice.findMany({ where: { freeze: true, cancelledAt: null, endsOn: { gte: weeks[0] } } }),
    prisma.devApp.findMany({ where: { stage: { notIn: ["on_hold"] } }, orderBy: { sortOrder: "asc" }, include: { roadmap: { where: { column: "now" }, select: { title: true }, take: 5 }, work: { where: { status: { in: ["to_plan", "ready", "building"] } }, select: { id: true, title: true, estimateWeeks: true }, take: 8 } } }),
  ]);
  return scheduleContext({
    weeks,
    blocks: blocks.map(b => ({ appKey: b.app.key, weekStart: b.weekStart, kind: b.kind, note: b.note })),
    closed: closed.map(c => ({ weekStart: c.weekStart, reason: c.reason })),
    freezes: notices.map(n => ({ from: n.startsOn, to: n.endsOn })),
    apps: apps.map(a => ({ key: a.key, name: a.name, stage: a.stage, now: a.roadmap.map(r => r.title), ready: a.work })),
  });
}

async function ideaData(ideaId: number) {
  const idea = await prisma.devIdea.findUniqueOrThrow({ where: { id: ideaId }, include: { app: { select: { name: true } } } });
  const apps = await prisma.devApp.findMany({ select: { name: true, tagline: true }, orderBy: { sortOrder: "asc" } });
  return ideaContext({ title: idea.title, detail: idea.detail, appName: idea.app?.name ?? null, apps: apps.map(a => a.tagline ? `${a.name} (${a.tagline})` : a.name) });
}

// ── Asking ─────────────────────────────────────────────────────────────────────────────────────────────────
export type AskInput = { scope: ClaudeScope; appId?: number; ideaId?: number; question: string; fromWeek?: string };

/** Ask Claude and keep its suggestions for someone to add. Refuses past the monthly limit. */
export async function askClaude(input: AskInput, by: { id: number; name: string }): Promise<ClaudeRunView | { error: string; code: number }> {
  if (!askClaudeOn()) return { error: "Ask Claude is switched off until its key (APPS_ANTHROPIC_API_KEY) is added in Railway", code: 503 };
  const before = await spendNow();
  if (before.stopped) return { error: `This month's Ask Claude limit (${poundsText(before.capPence)}) has been reached. It starts again on the 1st.`, code: 429 };
  const today = new Date().toISOString().slice(0, 10);
  let data: string;
  try {
    data = input.scope === "app" ? await appData(input.appId!) : input.scope === "idea" ? await ideaData(input.ideaId!) : await scheduleData(input.fromWeek ?? mondayOf(today));
  } catch {
    return { error: "Not found", code: 404 };
  }
  let model: string = ASK_CLAUDE_MODEL, inputTokens = 0, outputTokens = 0, pence = 0;
  const base = { scope: input.scope, appId: input.appId ?? null, ideaId: input.ideaId ?? null, question: input.question, userId: by.id, userName: by.name };
  try {
    const out = await extractJson<{ answer: string; suggestions: unknown }>({
      client: appsClient(), model: ASK_CLAUDE_MODEL, effort: "medium", maxTokens: 32000, feature: "apps-ask-claude",
      system: systemPrompt(input.scope, today),
      content: [{ type: "text", text: data }, { type: "text", text: `Request from ${by.name}: ${input.question}` }],
      schema: ANSWER_SCHEMA as unknown as Record<string, unknown>,
      onUsage: (m, u) => { model = m; inputTokens += u.input_tokens ?? 0; outputTokens += u.output_tokens ?? 0; pence += costPence(m, u); },
    });
    const suggestions = parseSuggestions(out.suggestions, input.scope);
    const row = await prisma.devClaudeRun.create({
      data: { ...base, answer: String(out.answer ?? "").slice(0, 4000), suggestions: JSON.stringify(suggestions), status: suggestions.some(canAdd) ? "open" : "done", model, inputTokens, outputTokens, costPence: pence },
      include: RUN_INCLUDE,
    });
    await warnIfNear(before.spentPence, before.spentPence + pence);
    return toRun(row);
  } catch (e) {
    const msg = e instanceof ClaudeOutputError ? e.message : e instanceof Anthropic.AuthenticationError ? "The Ask Claude key wasn't accepted: check APPS_ANTHROPIC_API_KEY in Railway" : e instanceof Anthropic.RateLimitError ? "Claude is busy: try again in a minute" : "Claude couldn't answer just now: try again";
    if (!(e instanceof ClaudeOutputError)) console.error("[ask-claude]", e instanceof Error ? e.message : e);
    await prisma.devClaudeRun.create({ data: { ...base, status: "failed", error: msg, model, inputTokens, outputTokens, costPence: pence } });
    return { error: msg, code: 502 };
  }
}

/** Tell the Apps people once a month when Ask Claude passes 80% of its limit. */
async function warnIfNear(was: number, now: number) {
  const line = ASK_CLAUDE_CAP_PENCE * ASK_CLAUDE_WARN_AT;
  if (was >= line || now < line) return;
  const people = (await prisma.user.findMany({ where: { id: { in: (await appsViewers()).map(p => p.id) } }, select: { id: true, role: true, permissions: true } })).filter(u => canManageApps(u.role, u.permissions));
  const title = now >= ASK_CLAUDE_CAP_PENCE ? `Ask Claude has reached this month's ${poundsText(ASK_CLAUDE_CAP_PENCE)} limit` : `Ask Claude has used ${poundsText(now)} of this month's ${poundsText(ASK_CLAUDE_CAP_PENCE)}`;
  const home = await appsHome();
  if (people.length) await deliver(people.map(u => ({ userId: u.id, kind: "app_claude_spend" as const, title, body: "It stops asking Claude at the limit and starts again on the 1st.", link: `${home}/apps/all` }))).catch(() => {});
}

// ── Adding what Claude suggested ─────────────────────────────────────────────────────────────────────────────
/** Add the picked suggestions (positions in the list, or "all"). Each records that it came from Claude, approved
 *  by `by`. Already-added ones are skipped, so adding twice never doubles up. */
export async function addSuggestions(runId: number, pick: number[] | "all", by: { id: number; name: string }): Promise<ClaudeRunView | { error: string } | null> {
  const run = await prisma.devClaudeRun.findUnique({ where: { id: runId } });
  if (!run) return null;
  if (run.status === "discarded" || run.status === "failed") return { error: "That answer can't be added" };
  const list = readSuggestions(run.suggestions);
  const want = pick === "all" ? list.map((_, i) => i) : [...new Set(pick)].filter(i => Number.isInteger(i) && i >= 0 && i < list.length).sort((a, b) => a - b);
  if (!want.length) return { error: "Pick at least one suggestion" };
  const actor: DevActor = { id: by.id, name: by.name, source: "claude" };
  const problems: string[] = [];
  const now = new Date().toISOString();
  for (const i of want) {
    const s = list[i];
    if (!canAdd(s) || isAdded(s)) continue;
    let made: number | { error: string } | null = null;
    if (s.type === "roadmap" && run.appId) {
      made = (await addRoadmapItem(run.appId, { column: s.column ?? "later", title: s.title!, note: s.note, label: "From Claude" }, actor)).id;
    } else if (s.type === "work" && run.appId) {
      const roadmapItemId = s.linksTo !== null ? (list[s.linksTo]?.addedId ?? null) : s.roadmapItemId;
      const parsed = parseWorkItem({ title: s.title, brief: s.note, stageNo: s.stageNo, stageOf: s.stageOf, estimateWeeks: s.estimateWeeks, plannedWeek: s.plannedWeek, roadmapItemId }, true);
      if ("error" in parsed) made = parsed;
      else { const w = await addWork(run.appId, parsed.patch, actor); made = "error" in w ? w : w.id; }
    } else if (s.type === "block") {
      const app = s.appKey ? await prisma.devApp.findUnique({ where: { key: s.appKey }, select: { id: true } }) : null;
      if (!app) made = { error: `No app "${s.appKey}"` };
      else {
        const r = await setBlock(app.id, mondayOf(s.plannedWeek!), { kind: s.kind === "planned" ? "planned" : "pencilled", note: s.note, workItemId: s.workItemId }, actor);
        made = "error" in r ? r : 0;
      }
    } else if (s.type === "score" && run.ideaId) {
      const r = await updateIdea(run.ideaId, { fit: s.fit, effort: s.effort, revenue: s.revenue }, actor);
      if (!r || "error" in r) made = r ?? { error: "That idea has gone" };
      else {
        const note = [s.note, s.competitors && `Competitors: ${s.competitors}`].filter(Boolean).join("\n\n").slice(0, 4000);
        if (note) await prisma.devIdea.update({ where: { id: run.ideaId }, data: { aiNote: note } });
        made = run.ideaId;
      }
    }
    if (made && typeof made === "object") problems.push(`${s.title ?? s.type}: ${made.error}`);
    else if (made !== null) { s.addedId = made || null; s.addedAt = now; }
  }
  const allDone = list.filter(canAdd).every(isAdded);
  const row = await prisma.devClaudeRun.update({
    where: { id: runId }, include: RUN_INCLUDE,
    data: { suggestions: JSON.stringify(list), status: allDone ? "done" : "open", decidedBy: by.name, decidedAt: new Date() },
  });
  if (problems.length && !list.some(isAdded)) return { error: problems.join("; ") };
  return { ...toRun(row), ...(problems.length ? { error: problems.join("; ") } : {}) };
}

/** Throw the rest away (anything already added stays). */
export async function discardRun(runId: number, by: { name: string }): Promise<ClaudeRunView | null> {
  const run = await prisma.devClaudeRun.findUnique({ where: { id: runId } });
  if (!run) return null;
  const row = await prisma.devClaudeRun.update({ where: { id: runId }, include: RUN_INCLUDE, data: { status: run.status === "open" ? (readSuggestions(run.suggestions).some(isAdded) ? "done" : "discarded") : run.status, decidedBy: by.name, decidedAt: new Date() } });
  return toRun(row);
}
