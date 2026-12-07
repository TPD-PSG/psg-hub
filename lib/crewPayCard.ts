// Replacing TeamTrack, stage 4a (7 Dec 2026): the PSG pay rate card, people's own rates and IR35 on the server.
// PSG staff see them; admins and staff who can edit production settings change them (as the day rates
// already worked). Never sent to clients, producers, freelancers or crew.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canEditProductions } from "@/lib/permissions";
import { positionKey } from "@/lib/crewBooking";
import { IR35_FACTORS, IR35_STATUS, ir35ReviewDue, ir35State, IR35_STATE_LABEL, readIr35Factors, type CardRate, type PersonRate } from "@/lib/crewPayCardCore";

export async function ratesUser(): Promise<{ userId: number; canEdit: boolean } | { error: NextResponse }> {
  const u = (await auth())?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin" && u.role !== "member") return { error: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  return { userId: Number(u.id), canEdit: canEditProductions(u.role, u.permissions) };
}
export const NO_EDIT = "Only admins, or staff who can edit production settings, can change rates";

const CARD_SELECT = { id: true, position: true, workerType: true, dayRate: true, halfDayRate: true, hourRate: true, overtimeAfter: true, overtimeRate: true, minHours: true, notes: true, chargeUnit: true, chargeRate: true, chargeHalfDayRate: true, chargeHours: true, clientNotes: true, onRateCard: true, sortOrder: true } as const;
export const rateCard = () => prisma.crewPayRate.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: CARD_SELECT });

/** Replace the rate card (positions left off are removed). */
export async function saveRateCard(rows: CardRate[]) {
  const keys = rows.map(x => positionKey(x.position));
  await prisma.$transaction([
    prisma.crewPayRate.deleteMany({ where: { key: { notIn: keys } } }),
    ...rows.map((x, i) => {
      const data = { position: x.position, workerType: x.workerType, dayRate: x.dayRate, halfDayRate: x.halfDayRate, hourRate: x.hourRate, overtimeAfter: x.overtimeAfter, overtimeRate: x.overtimeRate, minHours: x.minHours, notes: x.notes,
        chargeUnit: x.chargeUnit, chargeRate: x.chargeRate, chargeHalfDayRate: x.chargeHalfDayRate, chargeHours: x.chargeHours, clientNotes: x.clientNotes, onRateCard: x.onRateCard, sortOrder: i };
      return prisma.crewPayRate.upsert({ where: { key: keys[i] }, create: { ...data, key: keys[i] }, update: data });
    }),
  ]);
}

const PERSON_SELECT = { id: true, position: true, dayRate: true, halfDayRate: true, hourRate: true, notes: true, updatedAt: true, setBy: { select: { name: true } } } as const;
export const personRates = (crewId: number) => prisma.crewPersonRate.findMany({ where: { crewId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: PERSON_SELECT });

/** Replace one person's own rates. */
export async function savePersonRates(crewId: number, rows: PersonRate[], userId: number) {
  const keys = rows.map(x => positionKey(x.position));
  await prisma.$transaction([
    prisma.crewPersonRate.deleteMany({ where: { crewId, key: { notIn: keys } } }),
    ...rows.map((x, i) => {
      const data = { position: x.position, dayRate: x.dayRate, halfDayRate: x.halfDayRate, hourRate: x.hourRate, notes: x.notes, sortOrder: i, setById: userId || null };
      return prisma.crewPersonRate.upsert({ where: { crewId_key: { crewId, key: keys[i] } }, create: { ...data, crewId, key: keys[i] }, update: data });
    }),
  ]);
}

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/** A person's IR35 record as the pages show it. */
export function ir35View(c: { ir35Status: string | null; ir35ReviewedAt: Date | null; ir35Factors: string; ir35Notes: string | null; ir35By?: { name: string | null } | null }, today = new Date()) {
  const state = ir35State(c.ir35Status, c.ir35ReviewedAt, today);
  return {
    status: c.ir35Status, reviewedAt: day(c.ir35ReviewedAt), reviewDue: c.ir35ReviewedAt && c.ir35Status ? day(ir35ReviewDue(c.ir35ReviewedAt)) : null,
    state, stateLabel: IR35_STATE_LABEL[state], factors: readIr35Factors(c.ir35Factors), notes: c.ir35Notes, by: c.ir35By?.name ?? null,
  };
}

/** Every freelancer with their IR35 standing, most urgent first; and everyone with their own rate. */
export async function ratesOverview(today = new Date()) {
  const [freelancers, own] = await Promise.all([
    prisma.crew.findMany({
      where: { workerType: "freelancer" },
      select: { id: true, name: true, discipline: true, ir35Status: true, ir35ReviewedAt: true, ir35Factors: true, ir35Notes: true, ir35By: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.crewPersonRate.findMany({ select: { id: true, crewId: true, position: true, dayRate: true, halfDayRate: true, hourRate: true, notes: true, crew: { select: { name: true } } }, orderBy: [{ crew: { name: "asc" } }, { sortOrder: "asc" }] }),
  ]);
  const rank = { needs: 0, due: 1, current: 2 } as const;
  const ir35 = freelancers.map(c => ({ id: c.id, name: c.name, discipline: c.discipline, ...ir35View(c, today) })).sort((a, b) => rank[a.state] - rank[b.state] || a.name.localeCompare(b.name));
  return { ir35, ownRates: own.map(r => ({ id: r.id, crewId: r.crewId, name: r.crew.name, position: r.position, dayRate: r.dayRate, halfDayRate: r.halfDayRate, hourRate: r.hourRate, notes: r.notes })) };
}

/** The accountant's export: one row per freelancer, every factor answered. */
export async function ir35Rows(today = new Date()) {
  const rows = await prisma.crew.findMany({
    where: { workerType: "freelancer" },
    select: { name: true, email: true, company: true, ir35Status: true, ir35ReviewedAt: true, ir35Factors: true, ir35Notes: true, ir35By: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
  const header = ["Name", "Email", "Company", "Status", "Assessed", "Review due", "Standing", ...IR35_FACTORS.map(f => f.label), "Notes", "Recorded by"];
  const body = rows.map(c => {
    const v = ir35View(c, today);
    return [c.name, c.email, c.company, v.status ? IR35_STATUS[v.status as keyof typeof IR35_STATUS] : "Not assessed", v.reviewedAt, v.reviewDue, v.stateLabel,
      ...IR35_FACTORS.map(f => (v.factors[f.key] === "yes" ? "Yes" : v.factors[f.key] === "no" ? "No" : "")), v.notes, v.by];
  });
  return { header, body };
}
