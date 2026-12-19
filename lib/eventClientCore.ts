// Events stage 4.2 (19 Dec 2026, mock-up "Client view"): the client's own login. What's shared for them (sign off,
// comment, or for info), key dates, their fund in client terms, and messages. Pure rules, shared with the tests.

export const ITEM_KINDS = { signoff: "Sign off", comment: "Comment", info: "For info" } as const;
export type ItemKind = keyof typeof ITEM_KINDS;
export type Tone = "good" | "warn" | "bad" | "plain";

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const dm = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
const wdm = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });

export function readItem(b: Record<string, unknown>): { error: string } | { title: string; kind: ItemKind; note: string | null } {
  const title = txt(b.title, 120);
  if (!title) return { error: "Name what you're sharing (e.g. Site plan v3)" };
  const kind = (typeof b.kind === "string" && b.kind in ITEM_KINDS ? b.kind : "signoff") as ItemKind;
  return { title, kind, note: txt(b.note, 1000) || null };
}

/** The status line and the client's button, like the mock-up: "Shared 2 Dec · Sign off", "Approved 28 Nov · Signed off". */
export function itemShow(i: { kind: string; status: string; createdAt: Date | string; decidedAt: Date | string | null }): { line: string; label: string; tone: Tone; action: "signoff" | "comment" | "view" | null } {
  if (i.status === "approved") return { line: `Approved ${i.decidedAt ? dm(i.decidedAt) : ""}`.trim(), label: "Signed off", tone: "good", action: null };
  if (i.status === "changes") return { line: `Changes asked ${i.decidedAt ? dm(i.decidedAt) : ""}`.trim(), label: "Changes asked", tone: "warn", action: null };
  if (i.kind === "info") return { line: "For info", label: i.status === "seen" ? "Seen" : "View", tone: "plain", action: "view" };
  if (i.kind === "comment") return { line: i.status === "seen" ? `Commented ${i.decidedAt ? dm(i.decidedAt) : ""}`.trim() : "Draft", label: i.status === "seen" ? "Commented" : "Comment", tone: i.status === "seen" ? "good" : "plain", action: "comment" };
  return { line: `Shared ${dm(i.createdAt)}`, label: "Sign off", tone: "warn", action: "signoff" };
}

/** A client decision: approve or ask for changes (a comment needed), or a comment. */
export function readDecision(b: Record<string, unknown>, kind: string): { error: string } | { status: "approved" | "changes" | "seen"; comment: string | null } {
  const comment = txt(b.comment, 2000) || null;
  if (kind === "signoff") {
    if (b.decision === "approved") return { status: "approved", comment };
    if (b.decision === "changes") return comment ? { status: "changes", comment } : { error: "Say what you'd like changed" };
    return { error: "Sign it off, or ask for changes" };
  }
  if (kind === "comment") return comment ? { status: "seen", comment } : { error: "Write your comment" };
  return { status: "seen", comment: null };
}

export type KeyDate = { label: string; date: string; time: string | null };
export function readDates(raw: unknown): { error: string } | { dates: KeyDate[] } {
  if (!Array.isArray(raw)) return { error: "Key dates didn't come through" };
  if (raw.length > 30) return { error: "Up to 30 key dates" };
  const dates: KeyDate[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    const label = txt(r?.label, 80), date = txt(r?.date, 10), time = txt(r?.time, 5);
    if (!label && !date) continue;
    if (!label) return { error: "Name each key date" };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) return { error: `"${label}" needs a date` };
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: `"${label}": the time is like 11:00` };
    dates.push({ label, date, time: time || null });
  }
  return { dates };
}
export function savedDates(raw: string | null | undefined): KeyDate[] {
  if (!raw) return [];
  try { const r = readDates(JSON.parse(raw)); return "error" in r ? [] : r.dates; } catch { return []; }
}

/** Key dates for the client: the team's own, SAG meetings and licence deadlines, the build, opening and de-rig, by date. */
export function keyDates(e: { build: Date | string | null; liveStart: Date | string | null; derig: Date | string | null }, custom: KeyDate[], licences: { what: string; dateKind: string; date: Date | string | null }[]) {
  const iso = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
  const rows: { label: string; date: string; when: string }[] = [];
  const add = (label: string, d: string, by = false, time: string | null = null) => rows.push({ label, date: d, when: `${by ? "by " + dm(d) : wdm(d)}${time ? `, ${time}` : ""}` });
  for (const c of custom) add(c.label, c.date, false, c.time);
  for (const l of licences) if (l.date && /SAG/i.test(l.what)) add(l.what, iso(l.date), l.dateKind === "by");
  if (e.build) add("Build starts", iso(e.build));
  if (e.liveStart) add("Event opens", iso(e.liveStart));
  if (e.derig) add("De-rig finishes", iso(e.derig));
  const seen = new Set<string>();
  return rows.filter(r => { const k = `${r.label.toLowerCase()}|${r.date}`; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => a.date.localeCompare(b.date));
}

/** The fund as the client reads it: paid in, spent with suppliers, balance. */
export const clientFund = (t: { received: number; paidOut: number; held: number }) => ({ paidIn: t.received, spent: t.paidOut, balance: t.held });

export function readMessage(b: Record<string, unknown>): { error: string } | { body: string } {
  const body = txt(b.body, 4000);
  return body ? { body } : { error: "Write your message" };
}

export function readAccess(b: Record<string, unknown>): { error: string } | { name: string; email: string; kind: "client" | "venue_planner" } {
  const name = txt(b.name, 120), email = txt(b.email, 200).toLowerCase();
  if (!name) return { error: "Their name, please" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email doesn't look right" };
  return { name, email, kind: b.kind === "venue_planner" ? "venue_planner" : "client" };
}
