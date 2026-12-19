// Events stage 5.3 (19 Dec 2026): ✦ Ask Claude on an event. Draft the EMP, a risk assessment or a run sheet,
// summarise the debrief, list what's overdue, or answer a question, from the event's own facts only. Everything is a
// draft until a person reviews it. Pure parts, shared with the tests.

export const TASKS = {
  emp: { label: "Draft the EMP", needs: "safety", line: "An event management plan, section by section, from the event's details" },
  ra: { label: "Draft a risk assessment", needs: "safety", line: "Hazards, who's at risk, controls, and a 1–25 score before and after" },
  runsheet: { label: "Draft a run sheet", needs: "onday", line: "A day's timings, from the schedule, suppliers and line-up" },
  debrief: { label: "Summarise the debrief", needs: "wrap", line: "What went well, what to change, scores and ratings, in a page" },
  overdue: { label: "What's overdue", needs: "overview", line: "Everything late or at risk, most urgent first" },
  ask: { label: "Ask a question", needs: "overview", line: "Anything about this event" },
} as const;
export type Task = keyof typeof TASKS;
export const isTask = (v: unknown): v is Task => typeof v === "string" && v in TASKS;

export const SYSTEM = `You help PSG's events team (Production Solutions Group, UK) plan and run events. You are given the facts of one event from the PSG Hub.
Rules:
- Use only the facts given. Never invent names, numbers, dates, suppliers, licences or prices. Where something is needed but not in the facts, write [placeholder in square brackets] and say what's missing.
- UK English, plain words, short sentences. UK law and guidance where relevant (Health and Safety at Work Act, the Purple Guide, the Event Safety Guide, local authority SAG); never claim something is compliant.
- What you write is a draft for a competent person to check. Do not say it is approved or final.
- Plain text with simple headings and "- " bullets. No tables, no markdown symbols other than "- " and headings ending in a colon.`;

const ASKS: Record<Task, string> = {
  emp: "Draft an event management plan for this event. Use these headings, in order: Event overview and contacts; Site and layout; Build and de-rig; Crowd management; Fire; Medical, security and stewarding; Accessibility and welfare; Weather and wind limits; Traffic and transport (outdoor events only); Communications and radio; Emergency procedures; Licences and SAG. Under each, write what the facts support and list what's still needed as [placeholders]. Keep it to about two pages.",
  ra: "Draft a risk assessment for this event's build, live days and de-rig. List 8 to 14 hazards that fit this type of event and site. For each: the hazard; who might be harmed and how; existing controls; likelihood (1–5) × severity (1–5) = risk before; further controls; risk after; who's responsible (a role on the event). Use the PSG 1–25 scale. One hazard per bullet group.",
  runsheet: "Draft a run sheet for the event's first live day (or the day asked about). One line per item: HH:MM – what – where – who. Include get-in, supplier arrivals from the bookings, briefings, doors, the line-up or programme from the facts, breaks, close and get-out. Mark any time you had to assume with [check].",
  debrief: "Summarise this event's debrief for the client file and next year's planning: headline (client score, margin if given), what went well, what to change next year, safety (accidents, near misses, site log issues), supplier and crew ratings worth noting, and actions for next year. About half a page.",
  overdue: "List everything about this event that is overdue or at risk, most urgent first. For each: what it is, how late or how soon, and the next step with who should do it (a role). Group into: Overdue now; Due within two weeks; Watch. If nothing is overdue, say so in one line, then list what's coming up.",
  ask: "Answer the question below about this event, from the facts only. If the facts don't answer it, say what's missing and where in the Hub to add it.",
};

export function prompt(task: Task, facts: string, question?: string | null) {
  return `${ASKS[task]}${task === "ask" || (task === "runsheet" && question) ? `\n\nQuestion: ${question}` : ""}\n\nToday is ${new Date().toISOString().slice(0, 10)}.\n\nEvent facts:\n${facts}`;
}

export function readAsk(b: Record<string, unknown>): { error: string } | { task: Task; question: string | null } {
  if (!isTask(b.task)) return { error: "Choose what Claude should do" };
  const q = typeof b.question === "string" ? b.question.trim().slice(0, 1000) : "";
  if (b.task === "ask" && !q) return { error: "Type your question" };
  return { task: b.task, question: q || null };
}

/** Facts as labelled lines, skipping empties, capped so one event never sends too much. */
export function factText(sections: { title: string; lines: (string | null | undefined | false)[] }[], max = 24000) {
  const out = sections.map(s => ({ t: s.title, l: s.lines.filter((x): x is string => !!x && !!x.trim()) })).filter(s => s.l.length)
    .map(s => `${s.t}:\n${s.l.map(x => `- ${x}`).join("\n")}`).join("\n\n");
  return out.length > max ? `${out.slice(0, max)}\n[facts cut short]` : out;
}
