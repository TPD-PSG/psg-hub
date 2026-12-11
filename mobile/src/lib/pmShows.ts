// Phone apps stage 6 (9 Dec 2026): PMs and their shows. The lists come from /api/staff-app/shows/…; adding
// spend, making and sending a call sheet, and app access use the Hub's own routes, with the same checks.

export type BudgetStatus = { allocation: number; net: number; left: number; pct: number | null; level: 0 | 90 | 100; words: string };
export type ShowRow = { id: number; name: string; status: string; statusLabel: string; start: string | null; end: string | null; venue: string | null; budget: BudgetStatus | null; next: { title: string; at: string } | null; mine: boolean };
export type ShowsList = { shows: ShowRow[]; budget: boolean };

export type EventRow = { id: number; title: string; type: string; startAt: string; endAt: string; location: string | null; notes?: string | null };
export type ShowHome = {
  id: number; name: string; status: string; statusLabel: string; start: string | null; end: string | null; venue: string | null; isTour: boolean; team: string[];
  budget: (BudgetStatus & { warnings: { label: string; level: number }[] }) | null;
  schedule: EventRow[];
  callSheets: { count: number; next: { id: number; date: string; title: string | null; sent: boolean; changed: boolean } | null } | null;
  crew: { people: number; bookings: number; asks: number } | null;
  hs: { toSign: number; waiting: number } | null;
  // Stage 7m: show reports (older Hubs don't send this)
  reports?: { count: number; latest: { id: number; date: string | null; number: number | null; flags: number } | null } | null;
};

export type Fig = BudgetStatus & { gross: number; pm: number };
export type Spend = { id: number; description: string; supplier: string | null; poNumber: string | null; phase: string; net: number; gross: number; psg: boolean };
export type BudgetLineView = Fig & { id: number; description: string; nominalCode: string | null; spend: Spend[]; haulage: number };
export type ShowBudget = {
  id: number; name: string; totals: Fig;
  departments: (Fig & { name: string; lines: BudgetLineView[] })[];
  other: { label: string; net: number }[];
  pos: { id: number; number: string; status: string; statusLabel: string; supplier: string; total: number; raisedBy: string | null; createdAt: string; sentBack: string | null }[];
};

export type SheetRow = { id: number; date: string; title: string | null; venue: string | null; people: number; sentAt: string | null; changed: boolean; lastSend: { at: string; by: string | null; count: number } | null };
export type ShowSchedule = { id: number; name: string; logoUrl: string | null; callSheetsShown: boolean; events: EventRow[]; callSheets: SheetRow[] };
// One call sheet, as the Hub's /api/productions/[id]/call-sheets gives it
export type CallSheet = {
  id: number; date: string; title: string | null; venue: string | null; generalNotes: string | null; sentAt: string | null; changedSinceSent: boolean;
  entries: { id: number; discipline: string; name: string | null; role: string | null; callTime: string | null; notes: string | null; hasEmail: boolean }[];
  schedule: { title: string; type: string; startAt: string; endAt: string; location: string | null }[];
};

export type ShowCrew = {
  id: number; name: string;
  people: { id: number; crewId: number; name: string; discipline: string; role: string | null; phone: string | null; start: string | null; end: string | null; via: string | null }[];
  bookings: { id: number; name: string; status: string; first: string | null; last: string | null; open: number; booked: number }[];
  app: { open: boolean; endsOn: string | null; asked: { id: number; name: string; discipline: string }[]; given: { id: number; name: string; discipline: string }[] };
};
export type ShowHs = {
  id: number; name: string;
  docs: { id: number; name: string; crewSign: boolean; version: number; signed: { name: string; at: string }[]; waiting: string[] }[];
  toolbox: { count: number; recent: { id: number; signeeName: string; venueName: string | null; employer: string | null; createdAt: string }[] };
};

// The Budget tab's spend phases (value as stored, label as shown)
export const PHASES = [{ value: "Capitalisation", label: "Before opening" }, { value: "running", label: "Running" }, { value: "closing", label: "Closing" }] as const;
export const phaseLabel = (p: string) => PHASES.find((x) => x.value === p)?.label ?? (p === "pre-production" ? "Before opening" : p.charAt(0).toUpperCase() + p.slice(1));
export const poLabel = (n: string) => (/^PO/i.test(n) ? n : `PO ${n}`);

export const budgetTone = (b: { level: number } | null): "danger" | "warn" | "plain" => (b?.level === 100 ? "danger" : b?.level === 90 ? "warn" : "plain");
export const showKey = (id: number | string, part = "home") => `pm-show-${id}-${part}`;
export const pounds = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
