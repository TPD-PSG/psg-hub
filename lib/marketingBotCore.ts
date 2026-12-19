// Marketing bot rules (stage 1c, 6 Dec 2026). No server imports, so tests use it directly.
// The bot only drafts: whatever Claude returns is checked here before it's saved. Channels must be
// the brand's own, pictures must be cleared ones offered to it, designer credits are added by code,
// and every post lands inside the batch's week (Monday to Sunday, UK time).

/** Something in the Hub worth a post, a brief typed in, or a post sent back to be redrafted. */
export type Source = {
  key: string;            // e.g. "tws_build:12", "brief:4", "sent_back:88"
  type: string;           // tws_build | show_closed | rental_stock | tender_won | deal_won | new_team | brief | sent_back
  id: number;
  label: string;          // short name shown on the post and the Overview ideas list
  facts: string;          // what the Hub knows; the only facts the bot may use
  brandId: number | null;
  productionId: number | null;
  check?: string | null;  // a reminder for the approver (e.g. ask before naming someone)
  when: string;           // ISO date it happened
};

export type OfferedAsset = { id: number; title: string; needsCredit: boolean; creditLine: string | null; productionId: number | null };

export type RawDraft = { source?: unknown; channel?: unknown; title?: unknown; caption?: unknown; assetIds?: unknown; day?: unknown; time?: unknown };

export type CleanDraft = {
  sourceKey: string; channel: string; title: string; caption: string; assetIds: number[]; scheduledAt: Date; notes: string | null;
};

export const SOURCE_LABEL: Record<string, string> = {
  tws_build: "TWS build finished",
  show_closed: "Show closed",
  rental_stock: "New rental stock",
  tender_won: "Tender won",
  deal_won: "BD deal won",
  new_team: "New to the team",
  brief: "Brief",
  sent_back: "Sent back",
};

export const LOOK_BACK_DAYS = 14;
export const MAX_PER_SOURCE = 3;
export const MAX_PER_BRAND = 15;
const CAPTION_MAX = 3000;

// ── UK week arithmetic ────────────────────────────────────────────────────────────────────────
const ukParts = (d: Date) => {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(d);
  const g = (t: string) => p.find(x => x.type === t)?.value ?? "";
  return { ymd: `${g("year")}-${g("month")}-${g("day")}`, weekday: g("weekday") };
};
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const ukWeekday = (d: Date) => DAYS.indexOf(ukParts(d).weekday); // Monday = 0
const addDays = (ymd: string, n: number) => { const t = new Date(`${ymd}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

/** Monday (YYYY-MM-DD) of the week after the one `now` is in, UK time. */
export function nextWeekStart(now = new Date()): string {
  return addDays(ukParts(now).ymd, 7 - ukWeekday(now));
}
/** Is this a Monday, as YYYY-MM-DD? */
export const isMonday = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T12:00:00Z`).getUTCDay() === 1;

/** A UK wall-clock time on a day of the week (0 = Monday) as a real instant. */
export function ukTime(weekStartYmd: string, day: number, hhmm: string): Date {
  const ymd = addDays(weekStartYmd, day);
  const [h, m] = hhmm.split(":").map(Number);
  // Try GMT, then BST: take whichever reads back as the wanted UK time
  for (const off of [0, 1]) {
    const t = new Date(`${ymd}T${String(h - off).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`);
    if (h - off < 0) continue;
    const back = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(t);
    if (back === `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`) return t;
  }
  return new Date(`${ymd}T${hhmm}:00Z`);
}

export const weekLabel = (weekStartYmd: string) => {
  const f = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${f(weekStartYmd)} – ${f(addDays(weekStartYmd, 6))}`;
};

// ── Checking what came back ───────────────────────────────────────────────────────────────────
/** Suggested slots when the bot gives none or a bad one: weekday mornings, spread out. */
const SLOTS: [number, string][] = [[1, "09:30"], [3, "12:30"], [0, "10:00"], [2, "17:30"], [4, "09:00"], [1, "16:00"], [3, "08:30"]];
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function creditText(assets: OfferedAsset[]): string {
  const lines = [...new Set(assets.filter(a => a.needsCredit && a.creditLine?.trim()).map(a => a.creditLine!.trim()))];
  return lines.join(" · ");
}

/**
 * Turn the bot's reply into posts we're willing to save. Anything not allowed is dropped or fixed
 * here, never trusted: unknown sources, channels the brand doesn't have, pictures it wasn't offered
 * (or that belong to another show), too many posts, times outside the week.
 */
export function cleanDrafts(raw: unknown, ctx: { weekStart: string; channels: string[]; sources: Source[]; assets: OfferedAsset[] }): CleanDraft[] {
  const byKey = new Map(ctx.sources.map(s => [s.key, s]));
  // Posts for briefs and sent-back items are kept first, so the brand's limit never drops them
  const mustDo = (d: RawDraft) => { const t = typeof d.source === "string" ? byKey.get(d.source)?.type : undefined; return t === "brief" || t === "sent_back"; };
  const all = raw && typeof raw === "object" && Array.isArray((raw as { posts?: unknown }).posts) ? (raw as { posts: RawDraft[] }).posts : [];
  const list = [...all.filter(mustDo), ...all.filter(d => !mustDo(d))];
  const assets = new Map(ctx.assets.map(a => [a.id, a]));
  const perSource = new Map<string, number>();
  const out: CleanDraft[] = [];
  let slot = 0;
  for (const d of list) {
    if (out.length >= MAX_PER_BRAND) break;
    const src = typeof d.source === "string" ? byKey.get(d.source) : undefined;
    if (!src) continue;
    const channel = typeof d.channel === "string" ? d.channel : "";
    if (!ctx.channels.includes(channel)) continue;
    const caption = typeof d.caption === "string" ? d.caption.trim().slice(0, CAPTION_MAX) : "";
    if (!caption) continue;
    const n = perSource.get(src.key) ?? 0;
    if (n >= MAX_PER_SOURCE) continue;
    perSource.set(src.key, n + 1);
    // Pictures: only ones offered, from this source's show (or not tied to a show)
    const ids = Array.isArray(d.assetIds) ? [...new Set(d.assetIds.filter((x): x is number => Number.isInteger(x)))] : [];
    const picked = ids.map(i => assets.get(i)).filter((a): a is OfferedAsset => !!a && (a.productionId == null || a.productionId === src.productionId)).slice(0, 10);
    const credit = creditText(picked);
    const withCredit = credit && !caption.includes(credit) ? `${caption}\n\n${credit}` : caption;
    let day = Number.isInteger(d.day) && (d.day as number) >= 0 && (d.day as number) <= 6 ? (d.day as number) : -1;
    let time = typeof d.time === "string" && TIME_RE.test(d.time) ? d.time : "";
    if (day < 0 || !time) { const [sd, st] = SLOTS[slot++ % SLOTS.length]; if (day < 0) day = sd; if (!time) time = st; }
    const title = (typeof d.title === "string" && d.title.trim() ? d.title.trim() : src.label).slice(0, 120);
    const notes = [src.check, src.type === "sent_back" ? "Redrafted after being sent back" : null].filter(Boolean).join(" · ") || null;
    out.push({ sourceKey: src.key, channel, title, caption: withCredit, assetIds: picked.map(a => a.id), scheduledAt: ukTime(ctx.weekStart, day, time), notes });
  }
  return out;
}

// ── What the bot is told ──────────────────────────────────────────────────────────────────────
export const DRAFT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["posts"],
  properties: {
    posts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["source", "channel", "title", "caption", "assetIds", "day", "time"],
        properties: {
          source: { type: "string", description: "The key of the item this post is about, exactly as given" },
          channel: { type: "string", description: "One of the brand's channels, exactly as given" },
          title: { type: "string", description: "A short internal title for the post (not published)" },
          caption: { type: "string", description: "The post text, ready to publish" },
          assetIds: { type: "array", items: { type: "integer" }, description: "Ids of offered pictures to attach; empty if none fit" },
          day: { type: "integer", description: "0 = Monday … 6 = Sunday of the coming week" },
          time: { type: "string", description: "UK time to post, HH:MM (24-hour)" },
        },
      },
    },
  },
};

export const BOT_SYSTEM = `You draft social media posts for a theatre production company's marketing team. A person reviews every draft before anything is published.
Rules you must follow:
- Use only the facts given for each item. Never invent names, numbers, quotes, dates, clients, venues or outcomes. If the facts are thin, write a shorter post rather than adding detail.
- Write in the brand's voice and follow its guidance.
- Use only the channels listed for the brand, and suit each post to its channel (LinkedIn: professional, a few short paragraphs; Instagram: shorter, a few relevant hashtags; Facebook: friendly, short; Google Business Profile: plain and local; blog: a short draft with a headline).
- Attach pictures only from the offered list for that item, and only when they fit. Never describe a picture you were not offered.
- Briefs and sent-back items come first. Every brief gets at least one post, and the post must do exactly what the brief asks: its subject, angle, tone, length, call to action and channel if it names one. The brief's own words are facts you may use. Don't swap a brief's subject for another item, and don't water it down into a generic post.
- For an item sent back, rewrite it the way the approver's note asks; the note may ask for a different post altogether.
- Not every item needs a post on every channel. Up to ${MAX_PER_SOURCE} posts per item; spread them over the week at sensible UK times.
- No emojis unless the brand guidance asks for them.`;

export function botPrompt(brand: { name: string; voice: string | null; guidance: string | null; channels: string[] }, weekStart: string, sources: Source[], assets: OfferedAsset[], history: string[], extra: string[] = []): string {
  const lines: string[] = [];
  lines.push(`Brand: ${brand.name}`);
  lines.push(`Voice: ${brand.voice?.trim() || "Clear, friendly and professional."}`);
  if (brand.guidance?.trim()) lines.push(`Guidance: ${brand.guidance.trim()}`);
  lines.push(`Channels: ${brand.channels.join(", ")}`);
  lines.push(`Week: ${weekLabel(weekStart)} (day 0 is Monday ${weekStart})`);
  // Briefs and sent-back posts first, marked as must-dos, so they aren't lost among Hub items
  const must = sources.filter(s => s.type === "brief" || s.type === "sent_back");
  const rest = sources.filter(s => s.type !== "brief" && s.type !== "sent_back");
  const item = (s: Source) => {
    const pics = assets.filter(a => a.productionId == null || a.productionId === s.productionId);
    lines.push(`- key: ${s.key}`);
    lines.push(`  what: ${SOURCE_LABEL[s.type] ?? s.type}: ${s.label}`);
    lines.push(`  facts: ${s.facts.replace(/\n+/g, " ")}`);
    if (pics.length) lines.push(`  pictures: ${pics.slice(0, 12).map(a => `#${a.id} "${a.title}"`).join(", ")}`);
  };
  if (must.length) {
    lines.push("");
    lines.push("MUST DO FIRST: briefs from the team and posts sent back by the approver. Write a post for every one of these, doing exactly what it asks:");
    must.forEach(item);
  }
  if (rest.length) {
    lines.push("");
    lines.push(must.length ? "Then, if there's room, other things from the Hub worth a post:" : "Items to draft posts for:");
    rest.forEach(item);
  }
  if (history.length) {
    lines.push("");
    lines.push("Recent posts for this brand (don't repeat them):");
    for (const h of history.slice(0, 10)) lines.push(`- ${h.replace(/\n+/g, " ").slice(0, 200)}`);
  }
  // Anything else to know (stage 2d: campaigns running this week)
  lines.push(...extra);
  return lines.join("\n");
}

// ── The Friday email ──────────────────────────────────────────────────────────────────────────
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function batchEmail(o: { weekStart: string; link: string; brands: { name: string; posts: number }[] }) {
  const total = o.brands.reduce((n, b) => n + b.posts, 0);
  const subject = `Marketing batch for ${weekLabel(o.weekStart)}: ${total} post${total === 1 ? "" : "s"} to approve`;
  const rows = o.brands.map(b => `<li>${esc(b.name)}: ${b.posts} post${b.posts === 1 ? "" : "s"}</li>`).join("");
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111">
<p>The marketing bot has drafted next week's posts (${esc(weekLabel(o.weekStart))}).</p>
<ul>${rows}</ul>
<p>Nothing is posted until you approve it. Open the batch, untick anything to change, add a note and press Approve &amp; schedule.</p>
<p><a href="${esc(o.link)}">Open the batch in the PSG Hub</a></p></div>`;
  return { subject, html, total };
}
