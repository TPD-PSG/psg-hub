// Replacing TeamTrack, switch-over (7 Dec 2026): the checklist for switching TeamTrack off, and one pay
// run checked side by side. Toby's answers: no export from TeamTrack, so the comparison is by hand; it's
// the next crew pay day. The Hub lists its own pay run for that pay day, person by person (each day
// worked and the pay, as the self-bill run works it out), and someone ticks each one as matching
// TeamTrack, or says what's different. Ticks are kept per pay day, with who and when.
import { prisma } from "@/lib/prisma";
import { madeFor, preview } from "@/lib/selfBills";
import type { PayDay } from "@/lib/crewCore";

export const CHECKLIST_KEY = "teamtrackSwitchover";
export const compareKey = (payDay: string) => `teamtrackCompare:${payDay}`;

export const CHECKLIST = [
  { key: "people", label: "People brought in from TeamTrack", href: "/crew/import" },
  { key: "skills", label: "Skills and ratings brought in, and the skills sorted into groups", href: "/crew/skills" },
  { key: "rates", label: "Rate card and people's own rates checked against TeamTrack", href: "/crew/rates" },
  { key: "selfbill", label: "Self-billing wording added, and crew have signed it in the crew app", href: "/crew/rates" },
  { key: "bank", label: "Crew have added their bank details", href: "/crew" },
  { key: "app", label: "Crew invited to the crew app and logged in", href: "/crew" },
  { key: "bookings", label: "Bookings for the pay period entered in the Hub as well as TeamTrack", href: "/crew/bookings" },
  { key: "times", label: "Worked times confirmed in the Hub for the pay period", href: "/crew/bookings" },
  { key: "payrun", label: "Side-by-side pay run checked: every person ticked below", href: "#compare" },
  { key: "off", label: "TeamTrack switched off (and its subscription cancelled)", href: null },
] as const;
export type ItemKey = (typeof CHECKLIST)[number]["key"];
export const isItem = (k: unknown): k is ItemKey => CHECKLIST.some(i => i.key === k);

type Tick = { at: string; by: string; note?: string | null; ok?: boolean };

async function readSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await prisma.setting.findUnique({ where: { key } });
  try { const v = JSON.parse(s?.value ?? ""); return v && typeof v === "object" ? (v as T) : fallback; } catch { return fallback; }
}
const writeSetting = (key: string, v: unknown) => prisma.setting.upsert({ where: { key }, update: { value: JSON.stringify(v) }, create: { key, value: JSON.stringify(v) } });
const nameOf = async (userId: number) => { const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }); return u?.name || u?.email || "Someone"; };

/** The checklist with what's been ticked, and counts from the Hub to help decide. */
export async function checklist() {
  const done = await readSetting<Record<string, Tick>>(CHECKLIST_KEY, {});
  const [imported, rated, crew, agreed, banked, onApp] = await Promise.all([
    prisma.crew.count({ where: { teamtrackId: { not: null } } }),
    prisma.crew.count({ where: { skillLevels: { some: {} } } }),
    prisma.crew.count({ where: { workerType: "crew" } }),
    prisma.crew.count({ where: { workerType: "crew", selfBill: { some: {} } } }),
    prisma.crew.count({ where: { workerType: "crew", supplier: { bank: { isNot: null } } } }),
    prisma.crew.count({ where: { userId: { not: null } } }),
  ]);
  const hint: Partial<Record<ItemKey, string>> = {
    people: `${imported} ${imported === 1 ? "person has" : "people have"} a TeamTrack ID`,
    skills: `${rated} ${rated === 1 ? "person is" : "people are"} rated`,
    selfbill: `${agreed} of ${crew} crew have signed`,
    bank: `${banked} of ${crew} crew have bank details`,
    app: `${onApp} ${onApp === 1 ? "person has" : "people have"} a crew app login`,
  };
  return CHECKLIST.map(i => ({ ...i, hint: hint[i.key] ?? null, done: done[i.key] ?? null }));
}

export async function tickItem(key: ItemKey, done: boolean, userId: number) {
  const all = await readSetting<Record<string, Tick>>(CHECKLIST_KEY, {});
  if (done) all[key] = { at: new Date().toISOString(), by: await nameOf(userId) };
  else delete all[key];
  await writeSetting(CHECKLIST_KEY, all);
}

/** The Hub's pay run for a pay day, person by person, with the ticks against TeamTrack. */
export async function comparison(pd: PayDay, fallbackEntityId: number | null) {
  const [run, made, ticks] = await Promise.all([preview(pd, fallbackEntityId), madeFor(pd.payDay), readSetting<Record<string, Tick>>(compareKey(pd.payDay), {})]);
  const rows = [
    // Self-bills already made for this pay day
    ...made.map(b => ({ key: `b${b.id}`, name: b.name, made: b.reference, days: null as number | null, lines: [] as string[], total: b.total, problems: [] as string[] })),
    // Still to make: each day worked and expense, as it'll be billed
    ...run.people.map(p => ({
      key: `p${p.crewId}`, name: p.name, made: null as string | null,
      days: p.bills.reduce((n, b) => n + b.days, 0),
      lines: p.bills.flatMap(b => b.lines.map(l => `${l.description}: £${(l.quantity * l.unitPrice).toFixed(2)}`)),
      total: p.total,
      problems: [...p.problems, ...p.bills.flatMap(b => b.noRate.map(n => `No hourly rate for ${n.role} (${n.job}, ${n.date}): not paid yet`))],
    })),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const out = rows.map(r => ({ ...r, tick: ticks[r.key] ?? null }));
  return {
    payDay: pd, rows: out, waitingDays: run.waitingDays,
    checked: out.filter(r => r.tick).length, differ: out.filter(r => r.tick && r.tick.ok === false).length,
    total: Math.round(out.reduce((s, r) => s + r.total, 0) * 100) / 100,
  };
}

export async function tickRow(payDay: string, key: string, mark: { ok: boolean; note: string | null } | null, userId: number) {
  const all = await readSetting<Record<string, Tick>>(compareKey(payDay), {});
  if (mark) all[key] = { at: new Date().toISOString(), by: await nameOf(userId), ok: mark.ok, note: mark.note };
  else delete all[key];
  await writeSetting(compareKey(payDay), all);
}
