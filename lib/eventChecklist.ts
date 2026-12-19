// Events stage 1.5 (19 Dec 2026, mock-up "Checklist"): the countdown checklist. An event starts from the
// template for its type (or the one for any type); dates count back from the build, so they follow the dates.
import { prisma } from "@/lib/prisma";
import { londonToday } from "@/lib/today";
import { safeJson } from "@/lib/parse";
import { checklistDue, checklistOwner, checklistStatus, cleanTemplateItems, isEventType, DEFAULT_TEAM_ROLES, type TeamRole } from "@/lib/eventsCore";

/** Who can change an event's checklist: the events lead, PM and directors (Finance look; crew don't see it). */
export const canEditChecklist = (r: string | null) => r === "lead" || r === "director" || r === "pm";
/** Who can change the templates in Set up. */
export const canEditTemplates = (r: string | null) => r === "lead" || r === "director";

/** The template an event of this type starts from: one for the type, else one for any type. */
export async function templateFor(eventType: string) {
  return (await prisma.eventChecklistTemplate.findFirst({ where: { eventType }, orderBy: { id: "asc" } }))
    ?? prisma.eventChecklistTemplate.findFirst({ where: { eventType: null }, orderBy: { id: "asc" } });
}

/** Add a template's items to an event, leaving out any it already has (same title). Returns how many were added. */
export async function applyTemplate(eventRecordId: number, templateId: number) {
  const t = await prisma.eventChecklistTemplate.findUnique({ where: { id: templateId } });
  if (!t) return null;
  const have = new Set((await prisma.eventChecklistItem.findMany({ where: { eventRecordId }, select: { title: true } })).map(i => i.title.toLowerCase()));
  const last = await prisma.eventChecklistItem.aggregate({ where: { eventRecordId }, _max: { sortOrder: true } });
  const add = cleanTemplateItems(safeJson(t.items, [])).filter(i => !have.has(i.title.toLowerCase()));
  await prisma.$transaction([
    prisma.eventChecklistItem.createMany({ data: add.map((i, n) => ({ eventRecordId, weeks: i.weeks, title: i.title, who: i.who, sortOrder: (last._max.sortOrder ?? 0) + n + 1 })) }),
    prisma.eventRecord.update({ where: { id: eventRecordId }, data: { template: t.name } }),
  ]);
  return add.length;
}

/** A new event's checklist: copied from another event (nothing ticked), or from its type's template. */
export async function startChecklist(eventRecordId: number, eventType: string, copyFrom?: number) {
  if (copyFrom) {
    const src = await prisma.eventRecord.findUnique({ where: { id: copyFrom }, select: { template: true, checklist: { select: { weeks: true, title: true, who: true, sortOrder: true } } } });
    if (src?.checklist.length) {
      await prisma.$transaction([
        prisma.eventChecklistItem.createMany({ data: src.checklist.map(i => ({ ...i, eventRecordId })) }),
        prisma.eventRecord.update({ where: { id: eventRecordId }, data: { template: src.template } }),
      ]);
      return;
    }
  }
  const t = await templateFor(eventType);
  if (t) await applyTemplate(eventRecordId, t.id);
}

type EventForList = { id: number; template: string | null; liveStart: Date | null; eventsLeadId: number | null; teamRoles: string | null; production: { startDate: Date | null } };

/** The checklist as the event page shows it: each item's due date, status and who it falls to now. */
export async function checklistJson(e: EventForList) {
  const [items, templates, lead] = await Promise.all([
    prisma.eventChecklistItem.findMany({ where: { eventRecordId: e.id }, orderBy: [{ weeks: "desc" }, { sortOrder: "asc" }, { id: "asc" }] }),
    prisma.eventChecklistTemplate.findMany({ select: { id: true, name: true, eventType: true }, orderBy: { name: "asc" } }),
    e.eventsLeadId ? prisma.user.findUnique({ where: { id: e.eventsLeadId }, select: { name: true } }) : null,
  ]);
  const build = e.production.startDate ?? e.liveStart;
  const team = e.teamRoles == null ? DEFAULT_TEAM_ROLES : safeJson<TeamRole[]>(e.teamRoles, []);
  const today = londonToday();
  return {
    build, template: e.template, templates,
    items: items.map(i => {
      const due = checklistDue(build, i.weeks, i.dueDate);
      return { id: i.id, weeks: i.weeks, title: i.title, who: i.who, owner: checklistOwner(i.who, lead?.name ?? null, team), ownDate: !!i.dueDate, due, doneAt: i.doneAt, status: checklistStatus(due, i.doneAt, today) };
    }),
  };
}

/** Read an item from a request body: weeks, title, who and its own date (all optional on a change). */
export function readItem(body: Record<string, unknown>, partial: boolean) {
  const out: { weeks?: number; title?: string; who?: string | null; dueDate?: Date | null } = {};
  if (body.title !== undefined || !partial) {
    const t = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";
    if (!t) return { error: "Say what needs doing" };
    out.title = t;
  }
  if (body.weeks !== undefined || !partial) {
    const w = Math.round(Number(body.weeks ?? 0));
    if (!Number.isFinite(w) || w < 0 || w > 104) return { error: "Weeks before the build should be 0 to 104" };
    out.weeks = w;
  }
  if (body.who !== undefined) out.who = typeof body.who === "string" && body.who.trim() ? body.who.trim().slice(0, 80) : null;
  if (body.dueDate !== undefined) {
    if (body.dueDate === null || body.dueDate === "") out.dueDate = null;
    else {
      const d = new Date(String(body.dueDate));
      if (isNaN(d.getTime())) return { error: "That date doesn't look right" };
      out.dueDate = d;
    }
  }
  return out;
}

// ── Templates (Set up › Templates) ──
export function templateOut(t: { id: number; name: string; eventType: string | null; items: string; updatedAt: Date }) {
  return { id: t.id, name: t.name, eventType: t.eventType, items: cleanTemplateItems(safeJson(t.items, [])), updatedAt: t.updatedAt };
}

/** Read a template from a request body. */
export function readTemplate(body: Record<string, unknown>) {
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  if (!name) return { error: "Give the template a name" };
  const eventType = body.eventType === null || body.eventType === "" || body.eventType === undefined ? null : String(body.eventType);
  if (eventType !== null && !isEventType(eventType)) return { error: "Choose an event type, or any type" };
  const items = cleanTemplateItems(body.items);
  return { name, eventType, items: JSON.stringify(items) };
}
