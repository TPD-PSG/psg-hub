import { api } from "./api";
import { writeCache } from "./cache";

// Events stage 3.2: run sheets sent to crew phones. These mirror what /api/crew-app/events sends back.

export type EventItem = { id: number; name: string; where: string | null; first: string | null; last: string | null; sheets: number; nextDay: string | null; today: boolean; lastSent: string | null };
export type RunLine = { time: string; what: string; where: string; who: string; notes: string };
export type EventView = {
  id: number; name: string; where: string | null; first: string | null; last: string | null; endsOn: string | null;
  days: { day: string; label: string; phase: string; rows: RunLine[]; notes: string | null; sentAt: string }[];
  channels: { ch: number; label: string }[];
  siteContacts: { name: string; role: string | null; company: string | null; phone: string | null; radio: number | null }[];
  shifts: { id: number; role: string; days: string[]; cancelled: boolean }[];
  myIssues?: { id: number; day: string; time: string; text: string; place: string | null; status: "open" | "action" | "done"; action: string | null }[];
};
export const ISSUE_LABEL = { open: "Open", action: "Being dealt with", done: "Done" } as const;
export const eventKey = (id: string | number) => `crew-event-${id}`;

/** Save each event on the phone as soon as the list arrives, so a run sheet opens with no signal even if it was never opened. */
export async function saveEvents(list: EventItem[]) {
  for (const e of list) {
    try { await writeCache(eventKey(e.id), await api<EventView>(`/api/crew-app/events/${e.id}`)); } catch { /* no signal: try next time */ }
  }
}

/** What's on now and next, from "HH:MM" times in order. */
export function nowAndNext(rows: RunLine[], hm: string) {
  let now: RunLine | null = null, next: RunLine | null = null;
  for (const r of rows) { if (r.time <= hm) now = r; else { next = r; break; } }
  return { now, next };
}
