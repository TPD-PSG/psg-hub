// Marketing stage 3d-2 (6 Dec 2026): press releases and the media list, kept free of the database
// so tests can check them. A release is written in the Hub (or drafted by the bot from facts typed
// in), approved by the brand's approver, then emailed to each journalist on the chosen list one by
// one from Microsoft 365. Opens aren't tracked. Every email has an unsubscribe line, which works at
// once. Journalists are on the list for their work (legitimate interest), with a note of why.
import { bodyHtml, PRIVACY_EMAIL, ICO_NUMBER } from "./marketingEmailCore.ts";

export const RELEASE_STATUSES = [
  { key: "draft", label: "Draft", color: "#9ca3af" },
  { key: "sending", label: "Sending", color: "#f59e0b" },
  { key: "sent", label: "Sent", color: "#10b981" },
  { key: "cancelled", label: "Stopped", color: "#ef4444" },
] as const;
export const releaseStatus = (k: string) => RELEASE_STATUSES.find(s => s.key === k) ?? RELEASE_STATUSES[0];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, n) : null);
const ids = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];

/** A journalist or outlet for the media list. */
export function mediaInput(b: Record<string, unknown>): { name: string; email: string; outlet: string | null; beat: string | null; phone: string | null; brandIds: number[]; why: string } | { error: string } {
  const name = str(b.name, 120);
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  if (!name) return { error: "Give their name" };
  if (!EMAIL.test(email) || email.length > 200) return { error: "That email address doesn't look right" };
  const brandIds = ids(b.brandIds);
  if (!brandIds.length) return { error: "Choose which brand's releases they get" };
  const why = str(b.why, 300);
  if (!why || why.length < 5) return { error: "Say why they'd want our releases (e.g. \"Covers technical theatre for The Stage\")" };
  return { name, email, outlet: str(b.outlet, 120), beat: str(b.beat, 160), phone: str(b.phone, 40), brandIds, why };
}

/** A release from the page. Facts only: the Hub doesn't let an embargo sit in the past. */
export function releaseInput(b: Record<string, unknown>, now = new Date()): { headline: string; body: string; embargoUntil: Date | null; contactLine: string | null; mediaIds: number[] } | { error: string } {
  const headline = str(b.headline, 200);
  const body = typeof b.body === "string" ? b.body.trim().slice(0, 30000) : "";
  if (!headline) return { error: "Give it a headline" };
  if (body.length < 50) return { error: "Write the release first" };
  let embargoUntil: Date | null = null;
  if (b.embargoUntil) {
    const d = new Date(String(b.embargoUntil));
    if (isNaN(d.getTime())) return { error: "The embargo date doesn't look right" };
    if (d.getTime() < now.getTime() - 60e3) return { error: "The embargo is already over: clear it, or choose a later time" };
    embargoUntil = d;
  }
  return { headline, body, embargoUntil, contactLine: str(b.contactLine, 300), mediaIds: ids(b.mediaIds) };
}

/** Who a release goes to: the chosen journalists, or everyone on the brand's list; never anyone who
 *  unsubscribed. */
export function releaseRecipients<T extends { id: number; brandIds: number[]; unsubscribedAt: Date | string | null }>(all: T[], brandId: number, chosen: number[]): T[] {
  return all.filter(m => !m.unsubscribedAt && m.brandIds.includes(brandId) && (!chosen.length || chosen.includes(m.id)));
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ukTime = (d: Date) => d.toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** The release as an email (and as the preview). */
export function releaseEmail(o: { brand: string; color: string | null; headline: string; body: string; embargoUntil: Date | null; contactLine: string | null; unsubscribeUrl: string }): string {
  const strip = /^#[0-9a-f]{6}$/i.test(o.color ?? "") ? o.color : "#13203a";
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:660px">
<div style="background:${strip};color:#fff;padding:14px 18px;font-weight:bold;font-size:16px">${esc(o.brand)} · Press release</div>
<div style="padding:18px">
<p style="margin:0 0 10px;font-weight:bold;font-size:12px;letter-spacing:.08em;color:${o.embargoUntil ? "#b91c1c" : "#5f626a"}">${o.embargoUntil ? `EMBARGOED UNTIL ${esc(ukTime(o.embargoUntil).toUpperCase())} (UK)` : "FOR IMMEDIATE RELEASE"}</p>
<h1 style="font-size:22px;margin:0 0 14px">${esc(o.headline)}</h1>
${bodyHtml(o.body)}
<p style="margin:18px 0 0;font-weight:bold">ENDS</p>
${o.contactLine ? `<p style="margin:14px 0 0;color:#5f626a;font-size:13px">Press contact: ${esc(o.contactLine)}</p>` : ""}
</div>
<div style="padding:14px 18px;border-top:1px solid #ddd;color:#5f626a;font-size:12px;line-height:1.5">
You're on ${esc(o.brand)}'s media list for your work in theatre and live events. <a href="${esc(o.unsubscribeUrl)}" style="color:#5f626a">Unsubscribe</a> and you won't get any more.<br>
Production Solutions Group · privacy questions: ${PRIVACY_EMAIL} · ICO registration ${ICO_NUMBER}
</div></div>`;
}

/** The release as plain text, to copy into a portal or another email. */
export function releaseText(o: { headline: string; body: string; embargoUntil: Date | null; contactLine: string | null }): string {
  return [o.embargoUntil ? `EMBARGOED UNTIL ${ukTime(o.embargoUntil).toUpperCase()} (UK)` : "FOR IMMEDIATE RELEASE", "", o.headline, "", o.body.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, "$1 ($2)").replace(/^## /gm, ""), "", "ENDS", ...(o.contactLine ? ["", `Press contact: ${o.contactLine}`] : [])].join("\n");
}

// ── The bot's draft (only when someone presses "Draft with the bot") ────────────────────────────
export const RELEASE_SCHEMA = { type: "object", properties: { headline: { type: "string" }, body: { type: "string" } }, required: ["headline", "body"], additionalProperties: false } as const;

export const RELEASE_SYSTEM = `You draft a press release for a UK theatre production company, for a person to check before it goes to journalists.
Rules:
- Use only the facts you're given. Never invent names, quotes, numbers, dates, venues, clients or awards. If a quote is given, use it word for word with the name given; never write a quote yourself.
- British English, plain and factual. A headline under 15 words. The first paragraph says who, what, where and when.
- 250 to 450 words. Paragraphs separated by a blank line. You may use "## " for a "Notes to editors" heading at the end, with an "About" paragraph from the brand notes if given.
- No hype words ("revolutionary", "world-class"), no hashtags, no emojis.`;

export function releasePrompt(o: { brand: string; voice: string | null; guidance: string | null; facts: string }): string {
  return [`Brand: ${o.brand}`, o.voice ? `Brand voice: ${o.voice}` : null, o.guidance ? `Brand notes: ${o.guidance}` : null, `The facts:\n"""\n${o.facts}\n"""`, "Draft the release."].filter(Boolean).join("\n");
}

export function cleanRelease(x: unknown): { headline: string; body: string } | null {
  const v = x as { headline?: unknown; body?: unknown } | null;
  if (!v || typeof v.headline !== "string" || typeof v.body !== "string") return null;
  const headline = v.headline.trim().replace(/^["“]|["”]$/g, "").slice(0, 200);
  const body = v.body.trim().replace(/\n{3,}/g, "\n\n").slice(0, 30000);
  return headline && body.length >= 50 ? { headline, body } : null;
}
