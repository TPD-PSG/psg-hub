// Phone apps stage 7b (10 Dec 2026): meeting polls. Everything goes through the Hub's own
// /api/meeting-polls routes, with the same checks and emails as the website.

export type Answer = "yes" | "maybe" | "no";
export const ANSWER_LABEL: Record<Answer, string> = { yes: "Yes", maybe: "If need be", no: "No" };
export const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];
export const lengthText = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m / 60} hr${m === 60 ? "" : "s"}`);
export const MAX_SLOTS = 40;
export const MAX_INVITEES = 60;

export type PollRow = {
  id: number; title: string; owner: string; mine: boolean; production: { id: number; name: string } | null; status: string;
  invited: number; votes: number; iVoted: boolean; lengthMins: number; when: string | null; whenIs: "chosen" | "best" | null;
  first: string | null; last: string | null; closesAt: string | null;
};
export type PollList = {
  polls: PollRow[]; canCreate: boolean;
  productions?: { id: number; name: string }[]; people?: { id: number; name: string; role: string }[]; me?: number; admin?: boolean;
};

export type PollPerson = { key: string; name: string; userId: number | null; must: boolean; voted: boolean; answers: Record<number, Answer> };
export type PollView = {
  poll: {
    id: number; code: string; title: string; lengthMins: number; whereKind: string; whereText: string | null; note: string | null; closesAt: string | null;
    ifNeedBe: boolean; showVotes: boolean; status: string; confirmedSlotId: number | null; owner: { id: number; name: string };
    production: { id: number; name: string } | null; videoLink: string | null; onlineProvider: string | null;
  };
  invite?: { to: string[]; noEmail: string[]; mailOn: boolean };
  autoLinks?: { teams: boolean; zoom: boolean };
  slots: { id: number; startAt: string }[];
  scores: { slotId: number; yes: number; maybe: number; no: number; mustMissing: number; rank: number }[];
  bestSlotId: number | null;
  people: PollPerson[];
  votedCount: number; invitedCount: number;
  me: { canRun: boolean; canVote: boolean; myAnswers: Record<string, Answer> };
  voting: { open: boolean; why: string | null };
  sent?: { to: number; emailed: number; failed: number; mailOn: boolean } | null;
  linkError?: string | null;
  reminded?: unknown;
};

export const STATUS_WORD: Record<string, string> = { open: "Voting", confirmed: "Time chosen", cancelled: "Cancelled" };

/** "Mon 15 Dec, 10:00 to 11:00" in UK time, as the website shows it. */
export function slotLine(startIso: string, lengthMins: number) {
  const a = new Date(startIso), b = new Date(a.getTime() + lengthMins * 60_000);
  const day = a.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });
  const t = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  return `${day}, ${t(a)} to ${t(b)}`;
}

/** A time picked on the phone (a UK day and time) as the moment the Hub stores. */
export function ukMoment(day: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return null;
  // Try the day at that time as GMT, then shift by what London's clock reads then (BST is an hour on)
  const guess = new Date(`${day}T${time}:00Z`);
  const shown = guess.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/London" });
  const [gh, gm] = shown.split(":").map(Number), [h, m] = time.split(":").map(Number);
  let diff = (gh * 60 + gm) - (h * 60 + m);
  if (diff > 720) diff -= 1440; else if (diff < -720) diff += 1440;
  return new Date(guess.getTime() - diff * 60_000).toISOString();
}
