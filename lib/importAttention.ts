// Show-report emails the import couldn't use: not matched to a Hub show, no PDF, unreadable, or
// for one of several shows with the same name and it couldn't tell which (an admin chooses).
// Each full scheduled run replaces the list, so it always shows what's still sitting unread in
// the reports inbox. Admins see it in Hub Settings (via /api/admin/status, never /api/settings).
import type { PrismaClient } from "@prisma/client";
import { isReportAttachment } from "./reportFiles.ts";

export const ATTENTION_KEY = "report-import:attention";
/** Settings keys the app keeps for itself; /api/settings doesn't hand them out. */
export const INTERNAL_SETTING_PREFIXES = ["job:", "job-alert:", "report-import:"];

export type AttentionReason = "no_match" | "no_pdf" | "unreadable" | "which_show";
export type ShowChoice = { id: number; name: string; place: string | null };
export type AttentionItem = { subject: string; from: string | null; receivedAt: string | null; reason: AttentionReason; detail?: string; messageId?: string; choices?: ShowChoice[] };
export type Attention = { at: string; items: AttentionItem[] };

type Result = { subject?: string; from?: string | null; receivedAt?: string | null; status: string; messageId?: string; choices?: ShowChoice[] };

/** Reply-all chat on a report ("RE: Show report 17", no attachment, 14 Dec 2026): never a report.
 *  attachments (17 Dec 2026, "RE: Show report 21"): a reply whose only attachments aren't report files
 *  (a signature logo, a photo) is chat too. */
export const isReplyWithoutReport = (msg: { subject?: string | null; hasAttachments?: boolean; attachments?: { contentType?: string; name?: string }[] }) =>
  /^\s*(re|aw|sv|antw)\s*:/i.test(msg.subject ?? "") && (!msg.hasAttachments || (!!msg.attachments && !msg.attachments.some(isReportAttachment)));
/** Is the subject a reply (RE:, AW:, SV:, ANTW:)? */
export const isReplySubject = (subject?: string | null) => /^\s*(re|aw|sv|antw)\s*:/i.test(subject ?? "");

export function attentionReason(status: string): AttentionReason | null {
  if (status === "skipped_no_match") return "no_match";
  if (status === "skipped_no_pdf") return "no_pdf";
  if (status === "which_show") return "which_show";
  if (status === "error" || status.startsWith("error") || status.startsWith("parse_error") || status.startsWith("attachment_error")) return "unreadable";
  return null;
}

export function attentionFrom(results: Result[], now = new Date()): Attention {
  const items: AttentionItem[] = [];
  for (const r of results) {
    const reason = attentionReason(r.status);
    if (!reason) continue;
    items.push({
      subject: r.subject ?? "(no subject)", from: r.from ?? null, receivedAt: r.receivedAt ?? null, reason,
      ...(reason === "which_show" && r.messageId ? { messageId: r.messageId, choices: r.choices ?? [] } : {}),
      ...(reason === "no_match" && r.messageId ? { messageId: r.messageId } : {}), // so someone can choose its show
      ...(reason === "unreadable" && r.status !== "error" ? { detail: r.status.replace(/^parse_error: |^error: /, "").slice(0, 200) } : {}),
    });
  }
  items.sort((a, b) => (b.receivedAt ?? "").localeCompare(a.receivedAt ?? ""));
  return { at: now.toISOString(), items: items.slice(0, 100) };
}

export async function saveAttention(db: PrismaClient, attention: Attention) {
  const value = JSON.stringify(attention);
  await db.setting.upsert({ where: { key: ATTENTION_KEY }, update: { value }, create: { key: ATTENTION_KEY, value } });
}

export async function readAttention(db: PrismaClient): Promise<Attention | null> {
  const row = await db.setting.findUnique({ where: { key: ATTENTION_KEY } });
  try { return row ? (JSON.parse(row.value) as Attention) : null; } catch { return null; }
}

/** Take one email off the list once someone has chosen its show and it's imported. */
export async function removeAttentionItem(db: PrismaClient, messageId: string) {
  const a = await readAttention(db);
  if (!a) return;
  await saveAttention(db, { ...a, items: a.items.filter(i => i.messageId !== messageId) });
}

// Emails already read once that matched several same-named shows without telling which:
// message id → when. Kept 60 days, so the hourly import doesn't pay to read them again.
const UNDECIDED_KEY = "report-import:undecided";
export async function readUndecided(db: PrismaClient): Promise<Record<string, string>> {
  const row = await db.setting.findUnique({ where: { key: UNDECIDED_KEY } });
  try { return row ? (JSON.parse(row.value) as Record<string, string>) : {}; } catch { return {}; }
}
export async function saveUndecided(db: PrismaClient, v: Record<string, string>, now = Date.now()) {
  const keep = Object.fromEntries(Object.entries(v).filter(([, at]) => now - new Date(at).getTime() < 60 * 86400e3));
  const value = JSON.stringify(keep);
  await db.setting.upsert({ where: { key: UNDECIDED_KEY }, update: { value }, create: { key: UNDECIDED_KEY, value } });
}

/**
 * Save only what this run changed (added or settled), on top of what's stored now, so two runs at
 * once (the hourly import and someone choosing a show) can't undo each other and alert twice (round 4 audit).
 */
export async function mergeUndecided(db: PrismaClient, before: Record<string, string>, after: Record<string, string>) {
  const now = await readUndecided(db);
  for (const [id, at] of Object.entries(after)) if (!(id in before)) now[id] = at;
  for (const id of Object.keys(before)) if (!(id in after)) delete now[id];
  await saveUndecided(db, now);
}

/** A full run's list, less any email that's been settled since the run read it. */
export async function saveAttentionNow(db: PrismaClient, attention: Attention) {
  const still = await readUndecided(db);
  await saveAttention(db, { ...attention, items: attention.items.filter(i => i.reason !== "which_show" || !i.messageId || i.messageId in still) });
}

/** Report emails waiting for someone to say which same-named show they're for, that could be this one. */
export function waitingFor(attention: Attention | null, productionId: number) {
  return (attention?.items ?? [])
    .filter(i => i.reason === "which_show" && i.messageId && (i.choices ?? []).some(c => c.id === productionId))
    .map(i => ({ messageId: i.messageId!, subject: i.subject, from: i.from, receivedAt: i.receivedAt, choices: i.choices ?? [] }));
}
