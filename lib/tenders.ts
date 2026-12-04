// Tenders and bids, server side (build brief, stage 1, 4 Dec 2026). Who can see what:
// - admins and staff with the BD module ("directors and BD", Toby 4 Dec) see and change every tender;
// - any other PSG staff member sees only the bids they lead or have been added to, and can edit
//   them, log their time and add notes, but not decide go / no-go, add tenders or delete them.
// Clients and freelancers never see tenders. Costs of bid time are for the full viewers only.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { canAccess, parsePerms } from "@/lib/permissions";
import { answerStatus } from "@/lib/tenderLibraryCore";
import { isOutcome, isSource, isTenderStage, parseChecks, CHECKS, isScore, ukLocal, type Checks } from "@/lib/tendersCore";

export type TenderViewer = { userId: number; role: string; full: boolean };

export async function tenderViewer(): Promise<TenderViewer | { error: NextResponse }> {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const role = u.role ?? "member";
  if (role !== "admin" && role !== "member") return { error: NextResponse.json({ error: "Tenders are for PSG staff" }, { status: 403 }) };
  // Read the stored permissions (not the sign-in copy), so a change in Admin → Users counts at once
  const me = await prisma.user.findUnique({ where: { id: Number(u.id) }, select: { permissions: true, deactivatedAt: true } });
  if (!me || me.deactivatedAt) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  return { userId: Number(u.id), role, full: role === "admin" || canAccess(parsePerms(me.permissions), "bd", role) };
}

/** The tenders this person can see. */
export const visibleTenders = (v: TenderViewer) => (v.full ? {} : { OR: [{ leadId: v.userId }, { members: { some: { userId: v.userId } } }] });

/** Load one tender this person can see, or the error to send. */
export async function tenderFor(v: TenderViewer, idRaw: string) {
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id <= 0) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const t = await prisma.tender.findFirst({ where: { id, ...visibleTenders(v) }, select: { id: true, stage: true, decision: true, leadId: true } });
  if (!t) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { tender: t };
}

const PERSON = { select: { id: true, name: true, avatarUrl: true, color: true } };
export const TENDER_LIST = {
  lead: PERSON,
  members: { select: { user: PERSON } },
} as const;

export async function listTenders(v: TenderViewer) {
  return prisma.tender.findMany({
    where: visibleTenders(v),
    select: {
      id: true, title: true, buyer: true, source: true, portal: true, value: true, framework: true, closesAt: true, stage: true,
      decision: true, outcome: true, resultAt: true, leadId: true, updatedAt: true, ...TENDER_LIST,
    },
    orderBy: [{ closesAt: "asc" }, { id: "asc" }],
  });
}

/** Everything the tender page shows. */
export async function tenderDetail(v: TenderViewer, id: number) {
  const t = await prisma.tender.findFirst({
    where: { id, ...visibleTenders(v) },
    include: {
      ...TENDER_LIST,
      decidedBy: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
      time: { orderBy: [{ date: "desc" }, { id: "desc" }], include: { user: { select: { id: true, name: true } } } },
    },
  });
  if (!t) return null;
  return {
    ...t,
    checks: parseChecks(t.checks),
    // Costs (rates) only for directors and BD; everyone on the bid sees the hours
    time: t.time.map(e => ({ id: e.id, date: e.date, hours: e.hours, note: e.note, user: e.user, dayRate: v.full ? e.dayRate : null, mine: e.userId === v.userId })),
    canDecide: v.full,
    canDelete: v.full,
    full: v.full,
  };
}

// ── Fields from a form ────────────────────────────────────────────────────────

const text = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) || null : null);
/** A date ("2026-12-07") or date and time ("2026-12-07T12:00", taken as UK time). */
function when(v: unknown): Date | null | "bad" {
  if (v === "" || v == null) return null;
  if (typeof v !== "string") return "bad";
  const m = v.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/);
  if (!m) {
    const d = new Date(v); // a full ISO time from the API
    return Number.isNaN(d.getTime()) ? "bad" : d;
  }
  return ukLocal(m[1], m[2] ?? "00:00");
}
/** Tender fields from a form. `creating` = a new tender (a title is needed). */
export async function tenderFields(b: Record<string, unknown>, creating: boolean): Promise<{ data: Record<string, unknown> } | { error: string }> {
  const has = (k: string) => creating || k in b;
  const data: Record<string, unknown> = {};
  if (has("title")) { const t = text(b.title, 200); if (!t) return { error: "Give the tender a title" }; data.title = t; }
  for (const [k, n] of [["buyer", 160], ["portal", 80], ["portalRef", 80], ["cpv", 300], ["venue", 160], ["awardCriteria", 300], ["summary", 4000], ["notes", 4000]] as const) {
    if (has(k)) data[k] = text(b[k], n);
  }
  if (has("noticeUrl")) {
    const u = text(b.noticeUrl, 500);
    if (u && !/^https?:\/\//i.test(u)) return { error: "The notice link should start with https://" };
    data.noticeUrl = u;
  }
  if (has("source")) data.source = isSource(b.source) ? b.source : "manual";
  if (has("value")) {
    const raw = typeof b.value === "string" ? b.value.replace(/[£,\s]/g, "") : b.value;
    if (raw === "" || raw == null) data.value = null;
    else { const n = Number(raw); if (!Number.isFinite(n) || n < 0) return { error: "Value should be a number" }; data.value = n; }
  }
  if (has("framework")) data.framework = b.framework === true || b.framework === "true";
  for (const k of ["closesAt", "clarifyBy", "contractStart", "contractEnd"] as const) {
    if (!has(k)) continue;
    const d = when(b[k]);
    if (d === "bad") return { error: "A date isn't right" };
    data[k] = d;
  }
  if (data.contractStart && data.contractEnd && (data.contractEnd as Date) < (data.contractStart as Date)) return { error: "The contract ends before it starts" };
  if (has("stage") && b.stage !== undefined) {
    if (!isTenderStage(b.stage)) return { error: "Unknown stage" };
    data.stage = b.stage;
  }
  if (has("leadId")) {
    const id = b.leadId === "" || b.leadId == null ? null : Number(b.leadId);
    if (id !== null && !(await prisma.user.count({ where: { id, role: { in: ["admin", "member"] }, deactivatedAt: null } }))) return { error: "Pick a PSG staff member as bid lead" };
    data.leadId = id;
  }
  if ("outcome" in b) {
    if (b.outcome === null || b.outcome === "") { data.outcome = null; data.resultAt = null; }
    else if (!isOutcome(b.outcome)) return { error: "Unknown result" };
    else { data.outcome = b.outcome; data.resultAt = new Date(); }
  }
  if ("checks" in b) {
    const raw = b.checks as Record<string, { score?: unknown; note?: unknown }> | null;
    const next: Checks = {};
    for (const c of CHECKS) {
      const v = raw?.[c.key];
      if (!v) continue;
      next[c.key] = { score: isScore(v.score) ? v.score : null, note: typeof v.note === "string" ? v.note.trim().slice(0, 300) : "" };
    }
    data.checks = JSON.stringify(next);
  }
  return { data };
}

/** Set the bid team to exactly these PSG staff. */
export async function setMembers(tenderId: number, raw: unknown): Promise<string | null> {
  if (!Array.isArray(raw)) return "The bid team should be a list";
  const ids = [...new Set(raw.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 30);
  const ok = await prisma.user.findMany({ where: { id: { in: ids }, role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true } });
  if (ok.length !== ids.length) return "The bid team can only be PSG staff";
  await prisma.$transaction([
    prisma.tenderMember.deleteMany({ where: { tenderId, userId: { notIn: ids } } }),
    ...ids.map(userId => prisma.tenderMember.upsert({ where: { tenderId_userId: { tenderId, userId } }, create: { tenderId, userId }, update: {} })),
  ]);
  return null;
}

/** Library health: compliance items (insurances, policies…) past their date. Case studies join in stage 2. */
/** Library health: expired register items plus library answers due a review (stage 2). */
export async function outOfDateCount(now = new Date()) {
  const [register, answers] = await Promise.all([
    prisma.complianceItem.count({ where: { archived: false, OR: [{ expiresAt: { lt: now } }, { expiresAt: null, reviewAt: { lt: now } }] } }),
    prisma.libraryAnswer.findMany({ where: { archived: false }, select: { reviewedAt: true, reviewMonths: true } }),
  ]);
  return register + answers.filter(a => answerStatus(a, now) === "review").length;
}
