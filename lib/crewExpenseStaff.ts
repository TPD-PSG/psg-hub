// Crew expenses for staff (stage 2, 6 Dec 2026): who can check them, and the list grouped by job
// number. Crewing (anyone who can open a Rentals & Crew space) or Finance can approve, query or
// reject; admins can also change the mileage rate and recharge.
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { spacesFor } from "@/lib/spaces";
import { projectNumberOf, recharge, KIND_LABEL, STATUS_LABEL, type ExpenseKind, type ExpenseStatus, chargeOf, placeCode, homePostcodeOf, type PlaceVenue } from "@/lib/crewExpensesCore";

export type Checker = { userId: number; role: string; finance: boolean; viewOnly?: boolean };

/** Crewing or Finance: admins, staff with the Finance section, or staff who can open a Rentals & Crew space. */
/** The same, for changing anything: view-only Finance can look but not change (13 Dec 2026, round 5 audit). */
export async function requireExpenseWriter(): Promise<Checker | { error: NextResponse }> {
  const c = await requireExpenseChecker();
  if ("error" in c) return c;
  if (c.viewOnly) return { error: NextResponse.json({ error: "You have view-only access to Finance" }, { status: 403 }) };
  return c;
}

export async function requireExpenseChecker(): Promise<Checker | { error: NextResponse }> {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const u = session.user as { id?: string; role?: string; permissions?: string | null };
  const role = u.role ?? "", userId = Number(u.id);
  if (role === "admin") return { userId, role, finance: true };
  if (role !== "member") return { error: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  const perms = parsePerms(u.permissions);
  // Finance "view only" (6 Dec 2026) can look but doesn't get Finance's extra powers
  if (canAccess(perms, "finance", role)) return { userId, role, finance: !perms.financeViewOnly, viewOnly: !!perms.financeViewOnly };
  const finance = false;
  const rentals = (await spacesFor({ id: userId, role })).some(s => s.kind === "rentals");
  if (!rentals) return { error: NextResponse.json({ error: "Crew expenses are for Crewing and Finance" }, { status: 403 }) };
  return { userId, role, finance };
}

const VENUE_PC = { name: true, city: true, postcode: true } as const;
export const EXPENSE_INCLUDE = {
  crew: { select: { id: true, name: true, email: true, homePostcode: true, supplier: { select: { address: true } } } },
  offer: { select: { id: true, job: { select: { id: true, role: true, date: true, flexNumber: true, hire: { select: { id: true, number: true, title: true, flexNumber: true } }, production: { select: { id: true, name: true, venueRef: { select: VENUE_PC } } } } } } },
  hire: { select: { id: true, number: true, title: true, flexNumber: true } },
  pick: { select: { plan: { select: { id: true, name: true, venue: { select: VENUE_PC } } } } }, // crew app claims (stage 3c)
  production: { select: { id: true, name: true, job: { select: { number: true } }, venueRef: { select: VENUE_PC } } },
  checkedBy: { select: { name: true } },
  addedBy: { select: { name: true } },
  hireCost: { select: { id: true, hire: { select: { id: true, number: true, entity: { select: { slug: true } } } } } },
  salesInvoice: { select: { id: true, status: true } },
  crewInvoice: { select: { id: true, invoiceNumber: true, receivedAt: true } },
} satisfies Prisma.CrewExpenseInclude;

type Row = Prisma.CrewExpenseGetPayload<{ include: typeof EXPENSE_INCLUDE }>;

/** One claim as staff see it. */
export function expenseView(e: Row) {
  // Postcode areas for the sheet (11 Dec 2026): typed on the claim, else home, else the booking's venue
  const venues = [e.pick?.plan.venue, e.production?.venueRef, e.offer?.job.production?.venueRef].filter((v): v is PlaceVenue => !!v);
  const ctx = { home: homePostcodeOf(e.crew).postcode, venues };
  return {
    fromCode: e.kind === "mileage" ? placeCode(e.fromPlace, e.fromPostcode, ctx) : null, toCode: e.kind === "mileage" ? placeCode(e.toPlace, e.toPostcode, ctx) : null,
    fromPostcode: e.fromPostcode, toPostcode: e.toPostcode,
    id: e.id, sortOrder: e.sortOrder, crewId: e.crewId, crew: e.crew.name, kind: e.kind, kindLabel: KIND_LABEL[e.kind as ExpenseKind] ?? e.kind,
    description: e.description, shift: e.shift, date: e.date?.toISOString().slice(0, 10) ?? null,
    fromPlace: e.fromPlace, toPlace: e.toPlace, miles: e.miles, returnTrip: e.returnTrip, mileRate: e.mileRate, amount: e.amount,
    receipt: !!e.receiptName, receiptName: e.receiptName,
    status: e.status, statusLabel: STATUS_LABEL[e.status as ExpenseStatus] ?? e.status, checkNote: e.checkNote,
    checkedBy: e.checkedBy?.name ?? null, checkedAt: e.checkedAt?.toISOString() ?? null,
    source: e.source, addedBy: e.addedBy?.name ?? null, sentAt: e.createdAt.toISOString(),
    flexNumber: e.flexNumber, project: projectNumberOf(e),
    for: e.offer?.job.hire?.title ?? e.hire?.title ?? e.offer?.job.production?.name ?? e.production?.name ?? e.pick?.plan.name ?? null,
    job: e.offer ? { role: e.offer.job.role, date: e.offer.job.date.toISOString().slice(0, 10) } : null,
    // Stage 3: on the client's bill, and the crew invoice that paid it
    onBill: e.hireCost ? { kind: "hire" as const, label: `On hire ${e.hireCost.hire.number}`, link: e.hireCost.hire.entity.slug ? `/spaces/${e.hireCost.hire.entity.slug}/hires?hire=${e.hireCost.hire.id}` : null }
      : e.salesInvoice ? { kind: "invoice" as const, label: e.salesInvoice.status === "draft" ? "On a draft sales invoice" : "On a sales invoice", link: "/finance" }
      : null,
    crewInvoice: e.crewInvoice ? `Paid on their invoice${e.crewInvoice.invoiceNumber ? ` ${e.crewInvoice.invoiceNumber}` : ""}` : null,
  };
}
export type ExpenseView = ReturnType<typeof expenseView>;

/** Claims grouped by job number (none last), with each group's approved total and recharge. */
export function groupByProject(list: ExpenseView[], rechargePct: number) {
  const groups = new Map<string, ExpenseView[]>();
  for (const e of list) { const k = e.project ?? ""; groups.set(k, [...(groups.get(k) ?? []), e]); }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : b.localeCompare(a, "en-GB", { numeric: true })))
    // Dragged into order (12 Dec 2026): ordered claims first, in their order; the rest as they came
    .map(([project, all]) => {
      const items = all.map((e, i) => ({ e, i })).sort((a, b) => (a.e.sortOrder ?? 1e9) - (b.e.sortOrder ?? 1e9) || a.i - b.i).map(x => x.e);
      const approved = Math.round(items.filter(i => i.status === "approved").reduce((s, i) => s + i.amount, 0) * 100) / 100;
      const charged = Math.round(items.filter(i => i.status === "approved").reduce((s, i) => s + chargeOf(i), 0) * 100) / 100;
      return {
        project: project || null, for: items.find(i => i.for)?.for ?? null, items,
        waiting: items.filter(i => i.status === "submitted").length, approved, recharge: recharge(charged, rechargePct),
        toBill: items.filter(i => i.status === "approved" && !i.onBill).length,
      };
    });
}

export const loadExpense = (id: number) => prisma.crewExpense.findUnique({ where: { id }, include: EXPENSE_INCLUDE });
