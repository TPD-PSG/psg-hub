// Ask across live data (Dec 2026): the rules for Ask's read-only look-ups, browser-safe and with no
// imports, so the tests and the server agree. Claude never reads the database itself: it asks for one
// of these look-ups, the Hub runs it as the person asking (their shows, their companies, their hidden
// tabs), and Claude answers from what comes back.

export type AskTool = "find_shows" | "budgets" | "schedule" | "who_is_booked";
/** `shows` false: no Productions module in the Hub, so no show look-ups either (round 4 audit). */
export type AskViewerShape = { role: string; hidden: Set<string>; shows?: boolean };

/** The look-ups this person may use: budgets only if their Budget tab isn't hidden; bookings for PSG staff. */
export function toolsFor(v: AskViewerShape): AskTool[] {
  if (v.role === "client") return [];
  const out: AskTool[] = [];
  if (v.shows !== false) {
    out.push("find_shows", "schedule");
    if (!v.hidden.has("budget")) out.push("budgets");
  }
  if (v.role === "admin" || v.role === "member") out.push("who_is_booked");
  return out;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const isDay = (s: unknown): s is string => typeof s === "string" && DAY.test(s) && !isNaN(Date.parse(s));

/** A date range from what Claude asked for: defaults to the next two weeks, at most `maxDays` long. */
export function dayRange(input: { from?: unknown; to?: unknown }, today: string, defDays = 14, maxDays = 120): { from: string; to: string } {
  const from = isDay(input.from) ? input.from : today;
  let to = isDay(input.to) ? input.to : addDays(from, defDays - 1);
  if (to < from) to = from;
  if (to > addDays(from, maxDays - 1)) to = addDays(from, maxDays - 1);
  return { from, to };
}

export const optInt = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
export const optText = (v: unknown, max = 80) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Words for key-date types, as the Schedule tab shows them. */
export const KEY_DATE_WORDS: Record<string, string> = {
  design_presentation: "Design presentation", pre_production: "Pre-production", first_rehearsal: "First rehearsal",
  rehearsal_period: "Rehearsals", load_in: "Load-in", fit_up: "Fit-up", technical_rehearsal: "Tech rehearsal",
  dress_rehearsal: "Dress rehearsal", preview: "Preview", press_night: "Press night", performance: "Performance",
  get_out: "Get-out", other: "Key date",
};

/** A place the answer came from, shown under it as a link. */
export type AskSource = { label: string; href: string };
export function addSource(list: AskSource[], s: AskSource) {
  if (!list.some(x => x.href === s.href && x.label === s.label)) list.push(s);
}

/** What Claude is told about each look-up. Only the ones the person may use are sent. */
export const TOOL_DEFS: Record<AskTool, { description: string; input_schema: Record<string, unknown> }> = {
  find_shows: {
    description: "List the productions (shows, tours, events) the person asking can see: id, name, venue, dates, status, company and PM. Use it to find a show's id before looking at its budget or schedule.",
    input_schema: { type: "object", properties: {
      query: { type: "string", description: "Part of a show, venue or company name. Leave out to list them all." },
      include_archived: { type: "boolean", description: "Also list archived (finished) shows." },
    }, additionalProperties: false },
  },
  budgets: {
    description: "Live budget figures. With production_id: that show's budget by department and line (Allocation, PM Budget, Net Cost, Gross Cost, Variance; negative variance = over) and its warnings. Without: one row per live show with its totals and how many lines are nearly spent (90%+) or over. Net Cost is what overspend is measured on. Figures are £, ex VAT except Gross.",
    input_schema: { type: "object", properties: {
      production_id: { type: "integer", description: "From find_shows. Leave out for every live show." },
    }, additionalProperties: false },
  },
  schedule: {
    description: "What's happening and when: shows' runs, key dates (fit-up, tech, press night, get-out…), tour stops with load-in and performance dates, and schedule events. For one show, or every show the person can see.",
    input_schema: { type: "object", properties: {
      production_id: { type: "integer", description: "From find_shows. Leave out for every show." },
      from: { type: "string", description: "YYYY-MM-DD. Defaults to today." },
      to: { type: "string", description: "YYYY-MM-DD. Defaults to two weeks after from; at most 120 days." },
    }, additionalProperties: false },
  },
  who_is_booked: {
    description: "Which PSG staff and freelance crew are booked on what, and who is on holiday or leave, between two dates (the resource planner). Can be narrowed to people whose name contains some text.",
    input_schema: { type: "object", properties: {
      from: { type: "string", description: "YYYY-MM-DD. Defaults to today." },
      to: { type: "string", description: "YYYY-MM-DD. Defaults to two weeks after from; at most 92 days." },
      name: { type: "string", description: "Part of a person's name." },
    }, additionalProperties: false },
  },
};
