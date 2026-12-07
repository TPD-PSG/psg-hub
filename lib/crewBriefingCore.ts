// Replacing TeamTrack, stage 5c (7 Dec 2026): the briefing signed before clocking in. Toby: a standard
// PSG briefing (a setting) plus anything the PM adds on the booking; signed every day; tapping Clock in
// shows it, they tick and sign, and that clocks them in (no clocking in without signing). With neither
// written, there's nothing to sign. No database here, so the tests use it directly.

export const BRIEFING_MAX = 4000;

/** Tidy a briefing as typed: trimmed, line breaks kept, at most 4,000 characters. */
export const cleanBriefing = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, BRIEFING_MAX) : "");

/** The day's briefing: the standard one, then the booking's extras. Empty when neither is written. */
export function briefingFor(standard: string | null | undefined, extras: string | null | undefined) {
  const a = cleanBriefing(standard), b = cleanBriefing(extras);
  if (a && b) return `${a}\n\nFor this job:\n${b}`;
  return a || b;
}

/** Their sign-off: ticked "read and understood" and typed their name (at least two letters). */
export function readSignOff(v: unknown): { name: string } | { error: string } {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (o.agree !== true) return { error: "Tick that you've read and understood the briefing" };
  const name = typeof o.name === "string" ? o.name.trim().replace(/\s+/g, " ").slice(0, 120) : "";
  if ((name.match(/\p{L}/gu) ?? []).length < 2) return { error: "Type your name to sign" };
  return { name };
}
