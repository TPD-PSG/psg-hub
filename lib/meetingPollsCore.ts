// Meeting polls (Dec 2026): the rules, with no database, so the pages and tests share them.

export type Answer = "yes" | "maybe" | "no";
export const ANSWERS: Answer[] = ["yes", "maybe", "no"];
export const ANSWER_LABEL: Record<Answer, string> = { yes: "Yes", maybe: "If need be", no: "No" };

export type WhereKind = "teams" | "zoom" | "in_person" | "phone";
export const WHERE_LABEL: Record<WhereKind, string> = { teams: "Teams", zoom: "Zoom", in_person: "In person", phone: "Phone" };
export const isWhere = (v: unknown): v is WhereKind => typeof v === "string" && v in WHERE_LABEL;

export const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];
export const MAX_SLOTS = 40;
export const MAX_INVITEES = 60;
/** Polls (votes, link and all) are deleted this many days after their last time. */
export const KEEP_DAYS = 90;

/** The public link's code, and a voter's own key kept in their browser. */
export const CODE_RE = /^[A-Za-z0-9_-]{20,64}$/;
export const VOTER_KEY_RE = /^[A-Za-z0-9_-]{16,64}$/;

export const lengthText = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m / 60} hr${m === 60 ? "" : "s"}`);

const UK = "Europe/London";
/** "Tue 9 Dec, 10:00–11:00" in UK time. */
export function slotText(startIso: string | Date, lengthMins: number): string {
  const s = new Date(startIso), e = new Date(s.getTime() + lengthMins * 60_000);
  const day = s.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: UK });
  const t = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: UK });
  return `${day}, ${t(s)}–${t(e)}`;
}

/** UK wall-clock date + time ("2026-12-09", "10:00") → the moment, allowing for BST. */
export function ukMoment(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const guess = new Date(`${date}T${time}:00Z`);
  if (isNaN(guess.getTime())) return null;
  // What UK clocks read at that UTC moment; the gap is the UK offset then
  const read = new Date(guess.toLocaleString("en-US", { timeZone: UK }));
  const asUtc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() - (read.getTime() - asUtc.getTime()));
}

/** Clean the times offered: real dates, no repeats, in order, capped. */
export function cleanSlots(raw: unknown): Date[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: Date[] = [];
  for (const r of raw) {
    const d = new Date(typeof r === "string" || typeof r === "number" ? r : NaN);
    if (isNaN(d.getTime()) || seen.has(d.getTime())) continue;
    seen.add(d.getTime());
    out.push(d);
  }
  return out.sort((a, b) => a.getTime() - b.getTime()).slice(0, MAX_SLOTS);
}

/** A voter's answers: { slotId: answer } for this poll's slots only; "maybe" only when allowed. */
export function cleanAnswers(raw: unknown, slotIds: number[], ifNeedBe: boolean): Map<number, Answer> {
  const out = new Map<number, Answer>();
  if (!raw || typeof raw !== "object") return out;
  const ok = new Set(slotIds);
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const id = Number(k);
    if (!ok.has(id) || (v !== "yes" && v !== "maybe" && v !== "no")) continue;
    if (v === "maybe" && !ifNeedBe) continue;
    out.set(id, v);
  }
  return out;
}

export const cleanName = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 80) : "");
/** A typed email address, tidied, or "" if it doesn't look like one. */
export const cleanEmail = (v: unknown) => {
  const e = typeof v === "string" ? v.trim().toLowerCase() : "";
  return e.length <= 200 && /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/.test(e) ? e : "";
};
export const sameName = (a: string, b: string) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();

export type SlotIn = { id: number; startAt: string | Date };
export type VoteIn = { slotId: number; voterKey: string; answer: string };
export type MustIn = { voterKeys: string[] }; // each must-attend person, by the keys their votes could carry

export type SlotScore = { slotId: number; yes: number; maybe: number; no: number; mustMissing: number; rank: number };

/**
 * Score each time and rank them: every must-attend person able to come first (yes or if need be),
 * then the most yeses, then the most if-need-bes, then the earliest. Rank 1 is the best time.
 */
export function scoreSlots(slots: SlotIn[], votes: VoteIn[], must: MustIn[]): SlotScore[] {
  const scores = slots.map(s => {
    const vs = votes.filter(v => v.slotId === s.id);
    const can = new Set(vs.filter(v => v.answer === "yes" || v.answer === "maybe").map(v => v.voterKey));
    return {
      slotId: s.id, at: new Date(s.startAt).getTime(),
      yes: vs.filter(v => v.answer === "yes").length, maybe: vs.filter(v => v.answer === "maybe").length, no: vs.filter(v => v.answer === "no").length,
      mustMissing: must.filter(m => !m.voterKeys.some(k => can.has(k))).length,
    };
  });
  const order = [...scores].sort((a, b) => a.mustMissing - b.mustMissing || b.yes - a.yes || b.maybe - a.maybe || a.at - b.at);
  return scores.map(s => ({ slotId: s.slotId, yes: s.yes, maybe: s.maybe, no: s.no, mustMissing: s.mustMissing, rank: order.indexOf(s) + 1 }));
}

/** The best time, if anyone can come to it at all. */
export function bestSlot(scores: SlotScore[]): SlotScore | null {
  const top = scores.find(s => s.rank === 1);
  return top && top.yes + top.maybe > 0 ? top : null;
}

/** Whether people can still vote, and why not. */
export function votingState(p: { status: string; closesAt: Date | string | null; linkOn?: boolean }, now = new Date(), viaLink = false): { open: boolean; why: string | null } {
  if (p.status === "cancelled") return { open: false, why: "This poll has been cancelled." };
  if (p.status === "confirmed") return { open: false, why: "The time has been chosen, so voting has closed." };
  if (p.closesAt && new Date(p.closesAt) <= now) return { open: false, why: "Voting has closed." };
  if (viaLink && p.linkOn === false) return { open: false, why: "The organiser has turned this link off." };
  return { open: true, why: null };
}

/** The last time offered (for the 90-day clean-up). */
export const lastSlotAt = (slots: { startAt: Date | string }[]) => (slots.length ? Math.max(...slots.map(s => new Date(s.startAt).getTime())) : null);
export function isExpired(slots: { startAt: Date | string }[], createdAt: Date | string, now = new Date()): boolean {
  const last = lastSlotAt(slots) ?? new Date(createdAt).getTime();
  return now.getTime() - last > KEEP_DAYS * 86_400_000;
}

/** Starter templates (stage 4 lets people make and edit their own). */
export const STARTER_TEMPLATES = [
  { key: "production", title: "Production meeting", lengthMins: 60, whereKind: "teams" as WhereKind, forProduction: true },
  { key: "design", title: "Design meeting", lengthMins: 90, whereKind: "teams" as WhereKind, forProduction: true },
  { key: "internal", title: "Internal team meeting", lengthMins: 30, whereKind: "teams" as WhereKind, forProduction: false },
];

// ── Stage 2: confirming ─────────────────────────────────────────────────────

/** A meeting link must be a plain web address (Teams, Zoom or anything else); anything else is refused. */
export function cleanLink(v: unknown): string | null | false {
  if (v == null || (typeof v === "string" && !v.trim())) return null;
  if (typeof v !== "string") return false;
  const s = v.trim();
  try {
    const u = new URL(s);
    return (u.protocol === "https:" || u.protocol === "http:") && s.length <= 1000 ? s : false;
  } catch { return false; }
}

/** The UK calendar day of a moment ("2026-12-09"). */
export const ukDay = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: UK });
/** "10:00" in UK time. */
export const ukTime = (d: Date | string) => new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: UK });

/** What the invite says for where: the link, the address or the number, as the poll has it. */
export function whereLine(p: { whereKind: string; whereText: string | null; videoLink: string | null }): string {
  const kind = WHERE_LABEL[p.whereKind as WhereKind] ?? p.whereKind;
  if (p.whereKind === "teams" || p.whereKind === "zoom") return p.videoLink ? `${kind}: ${p.videoLink}` : `${kind} (link to follow)`;
  return p.whereText ? `${kind}: ${p.whereText}` : kind;
}

/**
 * The calendar file (.ics) for a confirmed meeting. The same UID every time, with `seq` going up,
 * so a re-sent invite replaces the old entry and a cancelled one removes it.
 */
type IcsPerson = { name: string; email: string };
export function pollIcs(o: { id: number; seq: number; title: string; start: Date | string; lengthMins: number; location: string | null; description: string; url: string; cancel?: boolean; stamp?: Date; organiser?: IcsPerson | null; attendees?: IcsPerson[] }): string {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const start = new Date(o.start), end = new Date(start.getTime() + o.lengthMins * 60_000);
  // Long lines are folded at 75 bytes, as calendars expect, never through the middle of a letter
  // such as é or an emoji (round 4 audit: it was 74 characters, too long with accents)
  const enc = new TextEncoder();
  const fold = (line: string) => {
    const parts: string[] = [];
    let cur = "", bytes = 0;
    for (const ch of line) {
      const n = enc.encode(ch).length, room = parts.length ? 74 : 75;
      if (bytes + n > room) { parts.push(cur); cur = ""; bytes = 0; }
      cur += ch; bytes += n;
    }
    parts.push(cur);
    return parts.map((x, i) => (i ? " " : "") + x).join("\r\n");
  };
  const cn = (s: string) => `"${s.replace(/["\r\n\\]/g, "").slice(0, 100)}"`;
  // A cancellation names the organiser and the people it's for, or some calendars won't take it out
  const people = o.cancel && o.organiser ? [
    `ORGANIZER;CN=${cn(o.organiser.name)}:mailto:${o.organiser.email}`,
    ...(o.attendees ?? []).map(a => `ATTENDEE;CN=${cn(a.name)};ROLE=REQ-PARTICIPANT:mailto:${a.email}`),
  ] : [];
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Production Solutions Group//PSG Hub//EN", "CALSCALE:GREGORIAN", `METHOD:${o.cancel ? "CANCEL" : "PUBLISH"}`,
    "BEGIN:VEVENT", `UID:psg-meeting-poll-${o.id}@psg-hub`, `SEQUENCE:${o.seq}`, `DTSTAMP:${utc(o.stamp ?? new Date())}`,
    `DTSTART:${utc(start)}`, `DTEND:${utc(end)}`, `SUMMARY:${esc(o.title)}`,
    ...(o.location ? [`LOCATION:${esc(o.location)}`] : []), `DESCRIPTION:${esc(o.description)}`, `URL:${o.url}`, ...people,
    `STATUS:${o.cancel ? "CANCELLED" : "CONFIRMED"}`, "END:VEVENT", "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

// ── Stage 4: busy times, reminders, templates ───────────────────────────────

export type BusyItem = { userId: number; name: string; start: string; end: string; what: string; maybe?: boolean };

/** Who's busy during a time offered: anything that overlaps it at all. */
export function busyDuring(start: Date | string, lengthMins: number, items: BusyItem[]): BusyItem[] {
  const s = new Date(start).getTime(), e = s + lengthMins * 60_000;
  return items.filter(i => new Date(i.start).getTime() < e && new Date(i.end).getTime() > s);
}

/** "Sam (Away), Jo (Beau: Tech)" for a cell's tooltip; each person once. */
export function busyText(items: BusyItem[]): string {
  const by = new Map<string, string[]>();
  for (const i of items) by.set(i.name, [...(by.get(i.name) ?? []), i.what + (i.maybe ? "?" : "")]);
  return [...by].map(([n, w]) => `${n} (${[...new Set(w)].join("; ")})`).join(", ");
}

/** A whole UK day (or half of one) as a span of time: from the start of `from` to the end of `to`. */
export function daySpan(from: Date | string, to: Date | string, startHalf = false, endHalf = false): { start: string; end: string } {
  const f = ukDay(from), t = ukDay(to);
  const start = ukMoment(f, startHalf ? "12:00" : "00:00")!;
  const endDay = new Date(`${t}T12:00:00Z`); endDay.setUTCDate(endDay.getUTCDate() + 1);
  const end = endHalf ? ukMoment(t, "12:00")! : ukMoment(endDay.toISOString().slice(0, 10), "00:00")!;
  return { start: start.toISOString(), end: end.toISOString() };
}

/** Reminders: not more than one every 6 hours by hand. */
export const REMIND_GAP_MS = 6 * 3_600_000;
export const canRemindNow = (remindedAt: Date | string | null, now = new Date()) => !remindedAt || now.getTime() - new Date(remindedAt).getTime() >= REMIND_GAP_MS;

/** The daily job reminds once, in the day before voting closes. */
export function dueAutoReminder(p: { status: string; autoRemind: boolean; closesAt: Date | string | null; remindedAt: Date | string | null; linkOn?: boolean }, now = new Date()): boolean {
  if (p.status !== "open" || !p.autoRemind || !p.closesAt) return false;
  const left = new Date(p.closesAt).getTime() - now.getTime();
  if (left <= 0 || left > 36 * 3_600_000) return false;
  return !p.remindedAt || now.getTime() - new Date(p.remindedAt).getTime() > 24 * 3_600_000;
}

export type TemplateInvitee = { userId?: number; name: string; email?: string; mustAttend: boolean };
/** A template's people, cleaned: Hub people by account, anyone else by name (email optional). */
export function cleanTemplateInvitees(raw: unknown): TemplateInvitee[] {
  if (!Array.isArray(raw)) return [];
  const out: TemplateInvitee[] = [];
  for (const r of raw.slice(0, MAX_INVITEES)) {
    const i = (r ?? {}) as Record<string, unknown>;
    const name = cleanName(i.name);
    const userId = Number(i.userId);
    if (Number.isInteger(userId) && userId > 0) { if (!out.some(x => x.userId === userId)) out.push({ userId, name: name || "Hub person", mustAttend: i.mustAttend === true }); continue; }
    if (!name) continue;
    const email = typeof i.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.email.trim()) ? i.email.trim().slice(0, 200) : undefined;
    out.push({ name, ...(email ? { email } : {}), mustAttend: i.mustAttend === true });
  }
  return out;
}

// ── Poll emails in PSG navy (Dec 2026) ──────────────────────────────────────
// Table-based with inline styles and bgcolor, so Outlook shows it as designed. As the What's new
// email: each colour is also painted as a one-colour gradient and pinned in a dark-mode media query,
// so Outlook's dark mode leaves the navy alone where it can.
export type PollEmail = {
  origin: string; firstName: string; label: string; line: string; title: string;
  rows: [string, string][]; note?: string | null; button?: { href: string; text: string } | null;
  footer: string; tone?: "normal" | "cancelled";
};

export function pollEmailHtml(o: PollEmail): string {
  const c = { page: "#000C3B", card: "#070B33", border: "#22307A", ink: "#FFFFFF", body: "#D9DEF3", muted: "#AEB7E0", label: o.tone === "cancelled" ? "#FFB4A8" : "#F2C46B", panel: "#0E1550", btn: "#C9D2F0", btnInk: "#000C3B", foot: "#A3AED6" };
  const FONT = "Montserrat,Arial,Helvetica,sans-serif", LABEL = "'Josefin Sans',Montserrat,Arial,Helvetica,sans-serif";
  const e = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const used = new Set<string>();
  const bg = (col: string) => { used.add(col); return `class="bg${col.slice(1)}" bgcolor="${col}" style="background-color:${col};background-image:linear-gradient(${col},${col})`; };
  const rows = o.rows.map(([k, v]) => `<tr><td style="padding:6px 16px 6px 0;font-family:${FONT};font-size:13px;color:${c.muted};vertical-align:top;white-space:nowrap">${e(k)}</td><td style="padding:6px 0;font-family:${FONT};font-size:14px;font-weight:700;color:${c.ink};word-break:break-word">${e(v)}</td></tr>`).join("");
  const body = `<body ${bg(c.page)};margin:0;padding:0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${bg(c.page)}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:560px;max-width:100%">
<tr><td ${bg(c.card)};border:1px solid ${c.border};border-top:4px solid #2B3BA8">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td style="padding:20px 28px;border-bottom:1px solid ${c.border}"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
  <td width="62"><img src="${o.origin}/email/psg-white.png" width="48" height="30" alt="Production Solutions Group" style="display:block;border:0"></td>
  <td style="font-family:${LABEL};font-size:11px;letter-spacing:3px;color:${c.muted};font-weight:700">PSG HUB</td></tr></table></td></tr>
<tr><td style="padding:24px 28px 8px;font-family:${FONT}">
  <div style="font-family:${LABEL};font-size:11px;letter-spacing:2.5px;color:${c.label};font-weight:700">${e(o.label.toUpperCase())}</div>
  <h1 style="margin:8px 0 10px;font-size:24px;line-height:1.25;font-weight:800;color:${c.ink}">${e(o.title)}</h1>
  <p style="margin:0;font-size:14px;line-height:1.6;color:${c.body}">Hi ${e(o.firstName)},</p>
  <p style="margin:6px 0 0;font-size:14px;line-height:1.6;color:${c.body}">${e(o.line)}</p>
</td></tr>
${o.rows.length ? `<tr><td style="padding:12px 28px 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${bg(c.panel)};border:1px solid ${c.border}"><tr><td style="padding:10px 16px"><table role="presentation" cellpadding="0" cellspacing="0" border="0">${rows}</table></td></tr></table></td></tr>` : ""}
${o.note ? `<tr><td style="padding:12px 28px 0;font-family:${FONT};font-size:14px;line-height:1.6;color:${c.body};white-space:pre-wrap">${e(o.note)}</td></tr>` : ""}
${o.button ? `<tr><td style="padding:20px 28px 4px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td ${bg(c.btn)};padding:12px 22px"><a href="${e(o.button.href)}" style="color:${c.btnInk};text-decoration:none;font-family:${FONT};font-weight:800;font-size:14px">${e(o.button.text)}</a></td></tr></table></td></tr>` : ""}
<tr><td style="padding:16px 28px 24px"></td></tr>
</table></td></tr>
<tr><td style="padding:16px 4px 0;font-family:${FONT};font-size:11px;line-height:1.6;color:${c.foot}">${e(o.footer)}<br>Production Solutions Group Limited · Unit 2, Cockshute Industrial Estate, Stoke on Trent, ST4 7AW</td></tr>
</table></td></tr></table></body></html>`;
  const pin = [...used].map(col => `.bg${col.slice(1)}{background-color:${col} !important;background-image:linear-gradient(${col},${col}) !important}`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>:root{color-scheme:light dark;supported-color-schemes:light dark}${pin}@media (prefers-color-scheme: dark){${pin}}</style><title>${e(o.title)}</title></head>
${body}`;
}
