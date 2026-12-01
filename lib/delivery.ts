// Finished and Delivery (TWS stage rework step 6, 1 Dec 2026). Pure rules, so the tests can load
// them. Finished shows every piece green (complete at every stage) or red, and the build can be
// marked finished once they're all green. Delivery is a dashboard: the live to-be-loaded list, the
// loading crew with their call times, each trailer's haulier, driver and times, a calendar and a
// countdown to the next trailer arriving or leaving.

// ── Finished ──────────────────────────────────────────────────────────────────────────────────
export type PieceState = {
  work: { department: string; status: string }[];
  approval: string | null; // PieceApproval.status
  packaged: boolean;
  samples: string[]; // statuses of the piece's samples
};

/** What's still to do on a piece before it's complete at every stage (empty = green). */
export function pieceMissing(p: PieceState): string[] {
  const left: string[] = [];
  if (p.samples.some(s => s !== "approved")) left.push("Samples");
  const build = p.work.filter(w => w.department !== "scenic");
  if (build.some(w => w.status !== "done")) left.push("Build");
  if (p.work.some(w => w.department === "scenic" && w.status !== "done")) left.push("Scenic");
  if (p.approval !== "approved") left.push("Final approval");
  if (!p.packaged) left.push("Packaged");
  return left;
}

/** Can the build be marked finished? Every piece green. */
export function finishedBlock(pieces: { label: string; missing: string[] }[]): string | null {
  if (!pieces.length) return "The build has no pieces yet";
  const red = pieces.filter(p => p.missing.length);
  if (!red.length) return null;
  return red.length === 1 ? `${red[0].label} isn't complete yet (${red[0].missing.join(", ")})` : `${red.length} pieces aren't complete at every stage yet`;
}

// ── Delivery ──────────────────────────────────────────────────────────────────────────────────
type Body = Record<string, unknown>;
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
function when(v: unknown): Date | null | { error: string } {
  if (v === null || v === "" || v === undefined) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? { error: "That isn't a date and time" } : d;
}
const isErr = (x: unknown): x is { error: string } => !!x && typeof x === "object" && "error" in x;

/** A loading crew member from the form, checked. Only the fields present are changed. */
export function crewFields(b: Body, creating: boolean): { data: Record<string, unknown> } | { error: string } {
  const data: Record<string, unknown> = {};
  if (creating || "name" in b) { const n = text(b.name, 120); if (!n) return { error: "Add their name" }; data.name = n; }
  for (const [k, max] of [["role", 60], ["phone", 40], ["notes", 500]] as const) if (k in b) data[k] = text(b[k], max);
  if ("email" in b) { const e = text(b.email, 200); if (e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return { error: "That email doesn't look right" }; data.email = e?.toLowerCase() ?? null; }
  if ("callAt" in b) { const d = when(b.callAt); if (isErr(d)) return d; data.callAt = d; }
  return { data };
}

/** A trailer from the form, checked. Leaving must come after arriving. */
export function trailerFields(b: Body, creating: boolean, current?: { arriveAt: Date | null; departAt: Date | null }): { data: Record<string, unknown> } | { error: string } {
  const data: Record<string, unknown> = {};
  if (creating || "trailer" in b) { const t = text(b.trailer, 40); if (!t) return { error: "Give the trailer a number or name" }; data.trailer = t; }
  for (const [k, max] of [["haulier", 120], ["haulierPhone", 40], ["driverName", 120], ["driverPhone", 40], ["vehicleReg", 20], ["notes", 1000]] as const) if (k in b) data[k] = text(b[k], max);
  if (typeof data.vehicleReg === "string") data.vehicleReg = data.vehicleReg.toUpperCase();
  for (const k of ["arriveAt", "departAt", "deliverAt"] as const) if (k in b) { const d = when(b[k]); if (isErr(d)) return d; data[k] = d; }
  const arrive = (("arriveAt" in data ? data.arriveAt : current?.arriveAt) ?? null) as Date | null;
  const depart = (("departAt" in data ? data.departAt : current?.departAt) ?? null) as Date | null;
  if (arrive && depart && depart < arrive) return { error: "It can't leave before it arrives" };
  return { data };
}

export type DeliveryEvent = { at: string; kind: "arrive" | "depart" | "deliver" | "call" | "loading" | "due"; label: string };

/** Everything with a time on the dashboard, in order. */
export function deliveryEvents(x: {
  trailers: { trailer: string; arriveAt: Date | string | null; departAt: Date | string | null; deliverAt: Date | string | null }[];
  crew: { name: string; callAt: Date | string | null }[];
  loads: { piece: string; loadingAt: Date | string | null }[];
  dueOut: Date | string | null;
}): DeliveryEvent[] {
  const iso = (d: Date | string) => new Date(d).toISOString();
  const ev: DeliveryEvent[] = [];
  for (const t of x.trailers) {
    if (t.arriveAt) ev.push({ at: iso(t.arriveAt), kind: "arrive", label: `Trailer ${t.trailer} arrives` });
    if (t.departAt) ev.push({ at: iso(t.departAt), kind: "depart", label: `Trailer ${t.trailer} leaves` });
    if (t.deliverAt) ev.push({ at: iso(t.deliverAt), kind: "deliver", label: `Trailer ${t.trailer} due at the venue` });
  }
  // Crew sharing a call time show as one call
  const calls = new Map<string, string[]>();
  for (const c of x.crew) if (c.callAt) calls.set(iso(c.callAt), [...(calls.get(iso(c.callAt)) ?? []), c.name]);
  for (const [at, names] of calls) ev.push({ at, kind: "call", label: `Crew call: ${names.join(", ")}` });
  const loads = new Map<string, string[]>();
  for (const l of x.loads) if (l.loadingAt) loads.set(iso(l.loadingAt), [...(loads.get(iso(l.loadingAt)) ?? []), l.piece]);
  for (const [at, pieces] of loads) ev.push({ at, kind: "loading", label: `Loading: ${pieces.length > 3 ? `${pieces.slice(0, 3).join(", ")} and ${pieces.length - 3} more` : pieces.join(", ")}` });
  if (x.dueOut) ev.push({ at: iso(x.dueOut), kind: "due", label: "Due out" });
  return ev.sort((a, b) => a.at.localeCompare(b.at));
}

/** The next trailer arriving or leaving (what the countdown counts to), or null. */
export function nextTrailerMove(events: DeliveryEvent[], now: Date): DeliveryEvent | null {
  return events.find(e => (e.kind === "arrive" || e.kind === "depart") && new Date(e.at) > now) ?? null;
}

/** "2 days 4 hrs", "3 hrs 12 min", "45 min 10 sec". */
export function countdownText(ms: number): string {
  if (ms <= 0) return "now";
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const p = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (d) return `${p(d, "day")} ${p(h, "hr")}`;
  if (h) return `${p(h, "hr")} ${m} min`;
  return `${m} min ${sec} sec`;
}

/** The weeks of a month for the calendar, Monday first; days outside the month are null. */
export function monthWeeks(year: number, month: number): (string | null)[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => new Date(Date.UTC(year, month, i + 1)).toISOString().slice(0, 10))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}
