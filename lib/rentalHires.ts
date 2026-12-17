// Hires: checking dates and lines, and what a hire is short of over its dates.
import { emailsOf } from "@/lib/clients";
import { prisma } from "@/lib/prisma";
import { ownedFor, hiresAround, parseDay, text } from "@/lib/rentalAccess";
import { lineList, type LineIn } from "@/lib/rentalFields";
import { changedSince } from "@/lib/rentalQuoteVersions";
import { crewLineFields, crewLineText, crewQuantity } from "@/lib/crewLines";
import { clientAddressText } from "@/lib/clientAddress";
import { shortages, HIRE_STATUS, holdsKit, hireTotals, ourShare, hasOwnDates, dayOf, type DatedLine, type SectionDates } from "@/lib/rentals";
import { readFlexNumber } from "@/lib/crewExpensesCore";

// What the rentals side sees of a Finance flag (lib/financeFlags)
export const FLAG_SELECT = { id: true, kind: true, status: true, netAmount: true, vatAmount: true, reference: true, flaggedAt: true, doneAt: true, paidAt: true, flaggedBy: { select: { name: true } }, doneBy: { select: { name: true } } } as const;

// What the hire screen gets of each quote version (lib/rentalQuoteVersions); the snapshot is fetched on its own
export const VERSION_SELECT = { id: true, number: true, netAmount: true, grossAmount: true, sentAt: true, note: true, fingerprint: true, createdAt: true, createdBy: { select: { name: true } } } as const;

export const HIRE_INCLUDE = {
  lines: { orderBy: { sortOrder: "asc" as const }, include: { product: { select: { id: true, name: true, category: true, dayRate: true, weekRate: true, weightKg: true } } } },
  sections: { orderBy: { sortOrder: "asc" as const } },
  charges: { orderBy: { sortOrder: "asc" as const } },
  invoice: { select: { id: true, status: true, reference: true, netAmount: true, vatAmount: true, issueDate: true, dueDate: true } },
  costs: { select: { quantity: true, unitCost: true, sectionId: true } }, // travel and stay, for the margin (the panel loads them in full)
  subHires: { orderBy: { createdAt: "asc" as const }, include: { product: { select: { id: true, name: true } }, supplier: { select: { id: true, name: true } }, financeFlag: { select: FLAG_SELECT } } },
  financeFlags: { where: { kind: { in: ["invoice", "fees"] } }, select: FLAG_SELECT }, // its "ready to invoice" flag (3 Dec 2026), and a crew job's fees before the job (12 Dec)
  client: { select: { id: true, name: true, creditTerms: true } },
  photos: { orderBy: { id: "asc" as const }, select: { id: true, caption: true, createdAt: true, unit: { select: { barcode: true, product: { select: { name: true } } } } } }, // damage photos from check-in
  versions: { orderBy: { number: "desc" as const }, select: VERSION_SELECT },
  entity: { select: { name: true, hasSpace: true, slug: true, color: true, logoMime: true, updatedAt: true, address: true, phone: true, rentalTerms: true } },
  production: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  crewPlans: { where: { isTemplate: false }, orderBy: { id: "asc" as const }, select: { id: true, status: true, quoteGaps: true } }, // its crew booking (11 Dec 2026)
};

/** What a hire is short of over its dates, after what's sub-hired for it. Lines may carry their section's dates. */
export async function shortFor(entityId: number, hire: { id?: number; outDate: Date; returnDate: Date; lines: DatedLine[] }) {
  const [owned, others, subs] = await Promise.all([
    ownedFor(entityId), hiresAround(entityId, hire.outDate, hire.returnDate),
    hire.id ? prisma.rentalSubHire.findMany({ where: { hireId: hire.id }, select: { productId: true, quantity: true } }) : [],
  ]);
  const short = shortages({ ...hire, lines: ourShare(hire.lines, subs) }, owned, others);
  if (!short.length) return [];
  const names = new Map((await prisma.rentalProduct.findMany({ where: { id: { in: short.map(s => s.productId) } }, select: { id: true, name: true } })).map(p => [p.id, p.name]));
  return short.map(s => ({ ...s, name: names.get(s.productId) ?? "Product" }));
}

type HireBody = Record<string, unknown>;
/** Fields for a new hire (creating) or a change to one. Lines come back separately. */
export async function hireFields(b: HireBody, entityId: number, creating: boolean, was?: { outDate: Date; returnDate: Date }) {
  const data: Record<string, unknown> = {};
  if (creating || "title" in b) { const t = text(b.title, 160); if (!t) return { error: "Give the hire a name" }; data.title = t; }
  if ("clientName" in b) data.clientName = text(b.clientName, 160);
  if ("clientEmail" in b) {
    const e = text(b.clientEmail, 160);
    if (e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return { error: "That email address doesn't look right" };
    data.clientEmail = e;
  }
  if ("clientAddress" in b) data.clientAddress = typeof b.clientAddress === "string" && b.clientAddress.trim() ? b.clientAddress.trim().slice(0, 500) : null;
  if ("notes" in b) data.notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 4000) : null;
  if ("clientId" in b) {
    if (b.clientId == null || b.clientId === "") data.clientId = null;
    else {
      const c = await prisma.client.findUnique({ where: { id: Number(b.clientId) }, select: { id: true, name: true, billingEmail: true, billingAddress: true, address: true } });
      if (!c) return { error: "No such client" };
      data.clientId = c.id;
      // The client's name (and billing email) fill in unless given
      if (!text(b.clientName, 160)) data.clientName = c.name;
      if (!("clientEmail" in b) || !text(b.clientEmail, 160)) { const first = emailsOf(c.billingEmail)[0]; if (first) data.clientEmail = first; } // the first, when it has several
      // …and its billing address, unless one is given (8 Dec 2026)
      if (!("clientAddress" in b)) { const a = clientAddressText(c); if (a) data.clientAddress = a; }
    }
  }
  if ("productionId" in b) {
    if (b.productionId == null || b.productionId === "") data.productionId = null;
    else {
      const pid = Number(b.productionId);
      if (!(await prisma.production.findUnique({ where: { id: pid }, select: { id: true } }))) return { error: "No such production" };
      data.productionId = pid;
    }
  }
  let outDate = was?.outDate, returnDate = was?.returnDate;
  if (creating || "outDate" in b) { const d = parseDay(b.outDate); if (!d) return { error: "Give the date the kit goes out" }; outDate = d; data.outDate = d; }
  if (creating || "returnDate" in b) { const d = parseDay(b.returnDate); if (!d) return { error: "Give the date the kit comes back" }; returnDate = d; data.returnDate = d; }
  if (outDate && returnDate && returnDate < outDate) return { error: "The kit can't come back before it goes out" };
  if (outDate && returnDate && returnDate.getTime() - outDate.getTime() > 400 * 86_400_000) return { error: "A hire can be up to 400 days; split longer ones" };
  if ("status" in b) {
    if (typeof b.status !== "string" || !(b.status in HIRE_STATUS)) return { error: "Status is quote, confirmed, out, returned or cancelled" };
    data.status = b.status;
  }
  // Pricing and the quote
  for (const [k, max, msg] of [["chargeDays", 1000, "Days charged is 0 to 1000"], ["discountPct", 100, "The discount is 0 to 100%"], ["vatRate", 100, "VAT is 0 to 100%"]] as const) {
    if (!(k in b)) continue;
    if ((b[k] === null || b[k] === "") && k !== "vatRate") { data[k] = null; continue; }
    const n = Number(b[k]);
    if (!isFinite(n) || n < 0 || n > max) return { error: msg };
    data[k] = Math.round(n * 100) / 100;
  }
  // A deal price (17 Dec 2026): before VAT, for the whole hire; blank takes it off
  if ("dealPrice" in b) {
    if (b.dealPrice === null || b.dealPrice === "") data.dealPrice = null;
    else { const n = Number(b.dealPrice); if (!isFinite(n) || n < 0 || n > 1e7) return { error: "The deal price is £0 or more" }; data.dealPrice = Math.round(n * 100) / 100; }
  }
  // Charged on the week rate or the day rate (6 Dec 2026), and weeks charged if not its days in whole weeks
  if ("rateBasis" in b) {
    if (b.rateBasis != null && b.rateBasis !== "" && b.rateBasis !== "week" && b.rateBasis !== "day") return { error: "Charge by the week rate or the day rate" };
    data.rateBasis = b.rateBasis || null;
  } else if (creating) data.rateBasis = "week";
  if ("chargeWeeks" in b) {
    if (b.chargeWeeks === null || b.chargeWeeks === "") data.chargeWeeks = null;
    else { const n = Number(b.chargeWeeks); if (!isFinite(n) || n < 0 || n > 200) return { error: "Weeks charged is 0 to 200" }; data.chargeWeeks = Math.round(n * 100) / 100; }
  }
  for (const k of ["paymentTerms", "customerPo"] as const) if (k in b) data[k] = text(b[k], 80);
  // Crew job: fees before the job? true / false, or null to follow the client (12 Dec 2026)
  if ("feesFirst" in b) data.feesFirst = b.feesFirst === true ? true : b.feesFirst === false ? false : null;
  // The Flex job number, for crew expenses (6 Dec 2026), until Flex is switched off
  if ("flexNumber" in b) { const fx = readFlexNumber(b.flexNumber); if ("error" in fx) return { error: fx.error }; data.flexNumber = fx.value; }
  if ("deliveryTo" in b) data.deliveryTo = typeof b.deliveryTo === "string" && b.deliveryTo.trim() ? b.deliveryTo.trim().slice(0, 500) : null;
  if ("terms" in b) data.terms = typeof b.terms === "string" && b.terms.trim() ? b.terms.trim().slice(0, 4000) : null;
  if ("delivery" in b) {
    if (b.delivery != null && b.delivery !== "" && b.delivery !== "collection" && b.delivery !== "delivery") return { error: "Delivery is collection or delivery" };
    data.delivery = b.delivery || null;
  }
  if ("validUntil" in b) {
    if (b.validUntil == null || b.validUntil === "") data.validUntil = null;
    else { const d = parseDay(b.validUntil); if (!d) return { error: "Valid until isn't a date" }; data.validUntil = d; }
  }
  // A kit hire, or a crew-only job (8 Dec 2026): set when it's made, kept after
  if (creating) {
    if (b.kind != null && b.kind !== "hire" && b.kind !== "crew") return { error: "A quote is a kit hire or a crew job" };
    data.kind = b.kind === "crew" ? "crew" : "hire";
  }
  if ("pdfDetail" in b) {
    if (b.pdfDetail !== "lines" && b.pdfDetail !== "sections") return { error: "The PDF shows every line or one price per section" };
    data.pdfDetail = b.pdfDetail;
  }
  // Event-quote sections: [{ id?, name, outDate?, returnDate?, chargeDays? }]; lines and charges name theirs by its place in this list
  let sections: SectionIn[] | null = null;
  if ("sections" in b) {
    if (!Array.isArray(b.sections) || b.sections.length > 40) return { error: "Sections must be a list of up to 40" };
    sections = [];
    for (const [i, x] of (b.sections as Record<string, unknown>[]).entries()) {
      const name = text(x?.name, 80);
      if (!name) return { error: "Give each section a name" };
      const own = !!(x?.outDate || x?.returnDate);
      const o = own ? parseDay(x.outDate) : null, r = own ? parseDay(x.returnDate) : null;
      if (own && (!o || !r)) return { error: `${name}: give both the date its kit goes out and the date it's back, or neither to use the hire's dates` };
      if (o && r && r < o) return { error: `${name}: its kit can't come back before it goes out` };
      if (o && r && outDate && returnDate && (dayOf(o) < dayOf(outDate) || dayOf(r) > dayOf(returnDate))) return { error: `${name}: its dates must sit inside the hire's dates` };
      let chargeDays: number | null = null;
      if (x?.chargeDays != null && x.chargeDays !== "") {
        const n = Number(x.chargeDays);
        if (!isFinite(n) || n < 0 || n > 1000) return { error: `${name}: days charged is 0 to 1000` };
        chargeDays = Math.round(n * 100) / 100;
      }
      let chargeWeeks: number | null = null;
      if (x?.chargeWeeks != null && x.chargeWeeks !== "") {
        const n = Number(x.chargeWeeks);
        if (!isFinite(n) || n < 0 || n > 200) return { error: `${name}: weeks charged is 0 to 200` };
        chargeWeeks = Math.round(n * 100) / 100;
      }
      const id = Number(x?.id);
      sections.push({ id: Number.isInteger(id) && id > 0 ? id : null, name, outDate: o, returnDate: r, chargeDays, chargeWeeks, sortOrder: i });
    }
  }
  const sectionAt = (v: unknown): number | null | "bad" => {
    if (v == null || v === "") return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n < 40 ? n : "bad";
  };
  let charges: HireChargeIn[] | null = null;
  if ("charges" in b) {
    if (!Array.isArray(b.charges) || b.charges.length > 50) return { error: "Charges must be a list of up to 50" };
    charges = [];
    for (const [i, c] of (b.charges as Record<string, unknown>[]).entries()) {
      // A crew line (a role, people and days) writes its own description and quantity
      const crew = c?.crewRole != null && c.crewRole !== "" ? crewLineFields(c) : null;
      if (crew && "error" in crew) return { error: crew.error };
      const description = crew ? crewLineText(crew.role, crew.people, crew.days, crew.hours, crew.units, crew.activity) : text(c?.description, 200);
      const quantity = crew ? crewQuantity(crew.people, crew.days, crew.units) : Number(c?.quantity ?? 1), unitPrice = Number(c?.unitPrice ?? 0);
      if (!description) return { error: "Each charge needs a description" };
      if (!isFinite(quantity) || quantity <= 0 || quantity > 10_000) return { error: "A charge's quantity is more than 0" };
      if (!isFinite(unitPrice) || Math.abs(unitPrice) > 1e7) return { error: "A charge's price is a number" };
      const cost = c?.unitCost == null || c.unitCost === "" ? null : Number(c.unitCost);
      if (cost != null && (!isFinite(cost) || cost < 0 || cost > 1e7)) return { error: "A charge's cost is a number of 0 or more" };
      const section = sectionAt(c?.section);
      if (section === "bad") return { error: "A charge's section isn't one of the hire's" };
      charges.push({ description, quantity, unitPrice: Math.round(unitPrice * 100) / 100, unitCost: cost == null ? null : Math.round(cost * 100) / 100, section, sortOrder: i,
        crewRole: crew?.role ?? null, crewPeople: crew?.people ?? null, crewDays: crew?.days ?? null, crewStart: crew?.start ?? null, crewEnd: crew?.end ?? null,
        crewDate: crew?.date ? new Date(`${crew.date}T00:00:00Z`) : null, crewUnit: crew?.unit ?? null,
        crewDayUnits: crew?.units ?? null, crewActivity: crew?.activity ?? null });
    }
  }
  let lines: Awaited<ReturnType<typeof lineList>> | null = null;
  if ("lines" in b) {
    lines = await lineList(b.lines, entityId);
    if ("error" in lines) return { error: lines.error };
  }
  const list = lines && "list" in lines ? lines.list : null;
  if (list?.some(l => l.section != null && sections && l.section >= sections.length) || charges?.some(c => c.section != null && sections && c.section >= sections.length))
    return { error: "A line's section isn't one of the hire's" };
  return { data, charges, lines: list, sections, outDate: outDate!, returnDate: returnDate! };
}

export type SectionIn = { id: number | null; name: string; outDate: Date | null; returnDate: Date | null; chargeDays: number | null; chargeWeeks?: number | null; sortOrder: number };

/** The sections a save works with: the ones sent, else the hire's own (in order). */
export async function sectionsFor(hireId: number | null, sent: SectionIn[] | null): Promise<SectionIn[]> {
  if (sent) return sent;
  if (!hireId) return [];
  return (await prisma.rentalHireSection.findMany({ where: { hireId }, orderBy: { sortOrder: "asc" } })).map(s => ({ id: s.id, name: s.name, outDate: s.outDate, returnDate: s.returnDate, chargeDays: s.chargeDays, chargeWeeks: s.chargeWeeks, sortOrder: s.sortOrder }));
}

/** Lines with the dates their kit is away, for checking what's free: by section place (as sent) or id (as saved). */
export function datedFor(hire: { outDate: Date; returnDate: Date }, secs: SectionIn[], lines: { productId: number; quantity: number; section?: number | null; sectionId?: number | null }[]): DatedLine[] {
  return lines.map(l => {
    const s = l.section != null ? secs[l.section] : l.sectionId != null ? secs.find(x => x.id === l.sectionId) : null;
    return { productId: l.productId, quantity: l.quantity, ...(s && hasOwnDates(s) ? { outDate: s.outDate!, returnDate: s.returnDate! } : { outDate: hire.outDate, returnDate: hire.returnDate }) };
  });
}

/**
 * Write a hire's sections (kept by id, so crew jobs and sub-hires stay with theirs), then its kit
 * lines and its own charges, each in the section at its place in the list. Crew charges follow
 * their bookings and are left alone.
 */
export type HireChargeIn = { description: string; quantity: number; unitPrice: number; unitCost: number | null; section: number | null; sortOrder: number; crewRole: string | null; crewPeople: number | null; crewDays: number | null; crewStart: string | null; crewEnd: string | null; crewDate: Date | null; crewUnit: string | null; crewDayUnits: number | null; crewActivity: string | null };
export async function writeContents(hireId: number, f: { sections: SectionIn[] | null; lines: LineIn[] | null; charges: HireChargeIn[] | null }) {
  const rated = f.lines ? await withRates(f.lines) : [];
  // All or nothing, so a failure part-way can't leave a hire with its kit lines gone (round 4 audit)
  await prisma.$transaction(async tx => {
    let ids: number[];
    if (f.sections) {
      const had = new Set((await tx.rentalHireSection.findMany({ where: { hireId }, select: { id: true } })).map(s => s.id));
      const keep = new Set(f.sections.map(s => s.id).filter((x): x is number => x != null && had.has(x)));
      await tx.rentalHireSection.deleteMany({ where: { hireId, id: { notIn: [...keep] } } });
      ids = [];
      for (const s of f.sections) {
        const data = { name: s.name, outDate: s.outDate, returnDate: s.returnDate, chargeDays: s.chargeDays, chargeWeeks: s.chargeWeeks ?? null, sortOrder: s.sortOrder };
        ids.push(s.id != null && keep.has(s.id) ? (await tx.rentalHireSection.update({ where: { id: s.id }, data })).id : (await tx.rentalHireSection.create({ data: { ...data, hireId } })).id);
      }
    } else ids = (await tx.rentalHireSection.findMany({ where: { hireId }, orderBy: { sortOrder: "asc" }, select: { id: true } })).map(s => s.id);
    const sid = (i: number | null | undefined) => (i != null && ids[i] != null ? ids[i] : null);
    if (f.lines) {
      await tx.rentalHireLine.deleteMany({ where: { hireId } });
      if (rated.length) await tx.rentalHireLine.createMany({ data: rated.map((l, i) => ({ ...l, hireId, sectionId: sid(f.lines![i].section) })) });
    }
    if (f.charges) {
      await tx.rentalHireCharge.deleteMany({ where: { hireId, crewJobId: null, costId: null } }); // crew and travel-and-stay lines follow their own
      if (f.charges.length) await tx.rentalHireCharge.createMany({ data: f.charges.map(({ section, ...c }) => ({ ...c, hireId, sectionId: sid(section) })) });
    }
  }, { timeout: 20000 });
}

/** Day and week rates copied from the products for lines that don't give their own */
export async function withRates(lines: LineIn[]) {
  const rates = new Map((await prisma.rentalProduct.findMany({ where: { id: { in: lines.map(l => l.productId) } }, select: { id: true, dayRate: true, weekRate: true } })).map(p => [p.id, p]));
  return lines.map((l, i) => ({
    productId: l.productId, quantity: l.quantity, note: l.note, sortOrder: i,
    dayRate: l.dayRate !== undefined ? l.dayRate : rates.get(l.productId)?.dayRate ?? null,
    weekRate: l.weekRate !== undefined ? l.weekRate : rates.get(l.productId)?.weekRate ?? null,
    unitPrice: l.accessoryOf != null ? 0 : l.unitPrice ?? null, discountPct: l.accessoryOf != null ? null : l.discountPct ?? null,
    accessoryOf: l.accessoryOf ?? null, // accessories go free with their product
    rateBasis: l.rateBasis ?? null,
  }));
}

type HireForTotals = Parameters<typeof hireTotals>[0];
type LineWithProduct = { productId: number; quantity: number; sectionId: number | null; product: { weightKg: number | null } };
/** A hire as the API sends it (to PSG staff): with its money, margin by section, and what it's short of */
export async function hireOut<T extends Omit<HireForTotals, "lines"> & { id: number; entityId: number; outDate: Date; returnDate: Date; sections: SectionDates[]; lines: (HireForTotals["lines"][number] & LineWithProduct)[] }>(h: T) {
  const lines = h.lines.map(l => ({ ...l, weightKg: l.product.weightKg }));
  const secs: SectionIn[] = h.sections.map((s, i) => ({ id: s.id, name: s.name ?? "", outDate: s.outDate ? new Date(s.outDate) : null, returnDate: s.returnDate ? new Date(s.returnDate) : null, chargeDays: s.chargeDays ?? null, chargeWeeks: s.chargeWeeks ?? null, sortOrder: i }));
  const versions = (h as { versions?: { number: number; fingerprint: string }[] }).versions;
  // Changed since the latest quote version (to send it again as the next one)
  const quoteChanged = versions ? changedSince(h as unknown as Parameters<typeof changedSince>[0], versions) : null;
  return { ...h, quoteChanged, totals: hireTotals({ ...h, lines }), shortages: await shortFor(h.entityId, { id: h.id, outDate: h.outDate, returnDate: h.returnDate, lines: datedFor(h, secs, h.lines) }) };
}

export { holdsKit };
