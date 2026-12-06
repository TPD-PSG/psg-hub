// Marketing stage 2d (6 Dec 2026): the campaign planner's rules, kept free of imports so the tests can
// load them. A campaign runs from a start day to an end day (UK dates, both included) for one or more
// brands, on some channels (none chosen = any channel), with a goal. Posts link to it.

export const MAX_DAYS = 366;

export type CampaignLike = { id: number; name: string; goal: string | null; startDate: string; endDate: string; brandIds: number[]; channels: string[] };

const YMD = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day as YYYY-MM-DD, or null. */
export function cleanDay(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!YMD.test(s)) return null;
  const d = new Date(`${s}T12:00:00Z`);
  return !isNaN(+d) && d.toISOString().slice(0, 10) === s ? s : null;
}

export const dayCount = (a: string, b: string) => Math.round((+new Date(`${b}T12:00:00Z`) - +new Date(`${a}T12:00:00Z`)) / 86400000) + 1;

/** A JSON list stored on the record, read safely. */
export function readList<T>(s: string | null | undefined): T[] {
  try { const v = JSON.parse(s ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}

type Input = { name?: unknown; goal?: unknown; startDate?: unknown; endDate?: unknown; brandIds?: unknown; channels?: unknown; notes?: unknown };
/** Check a campaign form. channelKeys = the channels that can be chosen. */
export function campaignInput(b: Input, channelKeys: string[]): { error: string } | { data: { name: string; goal: string | null; startDate: string; endDate: string; brandIds: number[]; channels: string[]; notes: string | null } } {
  const name = String(b.name ?? "").trim().slice(0, 120);
  if (!name) return { error: "Give the campaign a name" };
  const startDate = cleanDay(b.startDate), endDate = cleanDay(b.endDate);
  if (!startDate || !endDate) return { error: "Give it a start and end date" };
  if (endDate < startDate) return { error: "It has to end on or after the day it starts" };
  if (dayCount(startDate, endDate) > MAX_DAYS) return { error: "A campaign can run for a year at most" };
  const brandIds = Array.isArray(b.brandIds) ? [...new Set(b.brandIds.map(Number).filter(n => Number.isInteger(n) && n > 0))] : [];
  if (!brandIds.length) return { error: "Pick at least one brand" };
  const channels = Array.isArray(b.channels) ? [...new Set(b.channels.map(String))] : [];
  if (channels.some(c => !channelKeys.includes(c))) return { error: "Pick channels from the list" };
  const goal = String(b.goal ?? "").trim().slice(0, 500) || null;
  const notes = String(b.notes ?? "").trim().slice(0, 4000) || null;
  return { data: { name, goal, startDate, endDate, brandIds, channels, notes } };
}

/** The first and last day of a month (YYYY-MM) and how many days it has. */
export function monthSpan(month: string): { first: string; last: string; days: number } | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { first: `${month}-01`, last: `${month}-${String(days).padStart(2, "0")}`, days };
}

export const overlaps = (c: { startDate: string; endDate: string }, first: string, last: string) => c.startDate <= last && c.endDate >= first;

/** Where a campaign's bar sits in a month: day columns from 1, and whether it carries on either side. */
export function barIn(c: { startDate: string; endDate: string }, month: string): { from: number; to: number; before: boolean; after: boolean } | null {
  const s = monthSpan(month);
  if (!s || !overlaps(c, s.first, s.last)) return null;
  return {
    from: c.startDate < s.first ? 1 : Number(c.startDate.slice(8)),
    to: c.endDate > s.last ? s.days : Number(c.endDate.slice(8)),
    before: c.startDate < s.first,
    after: c.endDate > s.last,
  };
}

/** Planned, running or finished on a given day. */
export const stateOn = (c: { startDate: string; endDate: string }, today: string) => (today < c.startDate ? "planned" : today > c.endDate ? "finished" : "running");

/** The one campaign a post fits (its brand, channel and day), or null when none or several do. */
export function matchCampaign(campaigns: CampaignLike[], p: { brandId: number; channel: string; day: string }): number | null {
  const fits = campaigns.filter(c => c.brandIds.includes(p.brandId) && (!c.channels.length || c.channels.includes(p.channel)) && c.startDate <= p.day && c.endDate >= p.day);
  return fits.length === 1 ? fits[0].id : null;
}

/** Lines for the bot's prompt about campaigns running in the week (empty when none). */
export function campaignLines(campaigns: CampaignLike[]): string[] {
  if (!campaigns.length) return [];
  return [
    "",
    "Campaigns running this week (lean posts towards these where it fits naturally; don't force it):",
    ...campaigns.map(c => `- ${c.name} (${c.startDate} to ${c.endDate})${c.channels.length ? ` on ${c.channels.join(", ")}` : ""}${c.goal ? `: ${c.goal.replace(/\n+/g, " ")}` : ""}`),
  ];
}
