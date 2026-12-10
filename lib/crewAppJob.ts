// Crew app (stage 3b, 7 Dec 2026): one shift's job page in the crew app. What they need on the day:
// their days and calls, where (with the address), what to wear, the crew chief to report to (with a
// Call button), the PM, their hotel, who else is on (names and roles only), notes, and the info pack.
// Answers (Accept, "I can't do it", and "I can't make it any more" once accepted) go through their
// booking link's own POST, so the place opens again and the PM is told the same way.
// Only their own shifts; no rates, costs, emails or other people's phone numbers.
import { prisma } from "@/lib/prisma";
import { cellKey, readPlan } from "@/lib/crewPlanCore";
import { FILLS, HOTEL, PICK_STATUS, chiefRole, datesOf, pickMessage, readIds, type Hotel, type PickStatus } from "@/lib/crewPickCore";
import { PICK_INCLUDE, pickLines, pickName } from "@/lib/crewPicks";
import { inPack } from "@/lib/crewInfoPackCore";
import { clockView, CLOCK_SELECT } from "@/lib/crewClock";
import { briefingFor } from "@/lib/crewBriefingCore";
import { STAYS_INCLUDE, myStayViews } from "@/lib/crewStays";
import { londonToday } from "@/lib/today";

/** Their own pick, with what the job page needs (null if it isn't theirs). */
export const loadMyPick = (pickId: number, crewId: number) => prisma.crewPlanPick.findFirst({
  where: { id: pickId, crewId, plan: { isTemplate: false } },
  include: {
    ...PICK_INCLUDE,
    clocks: { select: CLOCK_SELECT },
    stays: STAYS_INCLUDE, // accommodation (8 Dec 2026): their own hotel stays
    plan: {
      include: {
        venue: { select: { name: true, address: true, city: true, postcode: true } },
        pm: { select: { name: true, mobile: true } }, entity: { select: { name: true, phone: true } },
        picks: { where: { status: { in: FILLS.filter(s => s !== "quote") } }, include: PICK_INCLUDE },
      },
    },
  },
});
type MyPick = NonNullable<Awaited<ReturnType<typeof loadMyPick>>>;

export function jobView(k: MyPick, todayRaw?: string, standardBriefing = "") {
  const today = todayRaw ?? londonToday();
  const p = k.plan, content = readPlan(p.content);
  const ids = readIds(k.dayIds), dates = datesOf(content, ids).sort();
  const last = dates[dates.length - 1] ?? null;
  const past = !!last && last < today;
  const cancelled = p.status === "cancelled";
  const open = ["pencil", "confirmed", "sheet_sent"].includes(k.status) && !past && !cancelled;
  const role = content.roles.find(r => r.id === k.roleId)?.role ?? "Crew";
  const chief = chiefRole(content);
  const chiefPick = chief && chief.id !== k.roleId ? p.picks.find(x => x.roleId === chief.id && inPack(x.status)) ?? null : null;
  const roleOf = (id: string) => content.roles.find(r => r.id === id)?.role ?? "Crew";
  const order = (id: string) => content.roles.findIndex(r => r.id === id);
  const others = p.picks.filter(x => x.id !== k.id && inPack(x.status))
    .sort((a, b) => order(a.roleId) - order(b.roleId) || pickName(a).localeCompare(pickName(b)))
    .map(x => ({ name: pickName(x), role: roleOf(x.roleId) }));
  const v = p.venue;
  // Kit to bring (stage 5d): the role's kit for every shift, then anything extra on one day
  const roleKit = content.roles.find(r => r.id === k.roleId)?.kit?.trim() || null;
  const dayKit = content.days.filter(d => ids.includes(d.id)).map(d => ({ d, kit: content.cells[cellKey(k.roleId, d.id)]?.kit?.trim() })).filter(x => x.kit && x.kit !== roleKit)
    .map(x => `${x.d.date ? new Date(`${x.d.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : x.d.label || "One day"}: ${x.kit}`);
  return {
    id: k.id, token: k.token, status: k.status, statusLabel: PICK_STATUS[k.status as PickStatus] ?? k.status, answer: k.answer, reply: k.reply,
    past, cancelled, message: cancelled ? "This job has been cancelled. Sorry for the change." : pickMessage(k.status, k.answer, past),
    canAnswer: open && k.answer !== "accepted",
    canWithdraw: open && k.answer === "accepted",
    hasPack: inPack(k.status) && !cancelled,
    // Clocking in and out today (stage 5a)
    clock: clockView(k, content, k.clocks, new Date(), briefingFor(standardBriefing, p.briefing)),
    job: {
      role, name: p.name, first: dates[0] ?? null, last, days: pickLines(content, k.roleId, ids),
      where: v ? [v.name, v.address, v.city, v.postcode].filter(Boolean).join(", ") : p.venueText,
      wear: p.wear, notes: p.notes, kit: { all: roleKit, days: dayKit }, hotel: HOTEL[k.hotel as Hotel] ?? null, hotelNote: k.hotelNote, stays: myStayViews(k.stays),
      chief: chiefPick ? { name: pickName(chiefPick), phone: chiefPick.crew?.phone ?? null } : null,
      youAreChief: chief?.id === k.roleId, hasChief: !!chief,
      pm: p.pm ? { name: p.pm.name ?? "The PM", phone: p.pm.mobile ?? null } : null,
      company: p.entity?.name ?? "Production Solutions Group", phone: p.entity?.phone ?? null,
      others,
    },
  };
}
