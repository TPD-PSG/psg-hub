// Server-side helpers for the quote API routes.
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { nextNumber, nextRefFor, refPrefixOf, type RefKind, JOB_TYPES, QUOTE_STATUSES, readSectionTypes } from "@/lib/quotes";
import { refPrefix } from "@/lib/numberStart";

import { PROJECT_LOGO_SELECT } from "@/lib/projectLogo";

export const QUOTE_INCLUDE = {
  lines: { orderBy: { sortOrder: "asc" as const } },
  // Branding for the PDF: a company with its own space (e.g. TWS) gets its own logo and colours
  entity: { select: { id: true, name: true, hasSpace: true, slug: true, color: true, logoMime: true, updatedAt: true, address: true, phone: true, quoteTerms: true } },
  client: { select: { id: true, name: true, billingName: true, billingAddress: true, billingEmail: true, address: true } },
  opportunity: { select: { id: true, title: true, stage: true } },
  // The build's project logo goes on its quotes (its own, else its production's)
  job: { select: { id: true, number: true, title: true, endDate: true, deliveryMethod: true, deliveryNotes: true, files: PROJECT_LOGO_SELECT.files, forProduction: PROJECT_LOGO_SELECT.forProduction } },
  createdBy: { select: { id: true, name: true } },
};

/** PSG staff only (admins and members); returns the user id or an error response. */
export async function requireStaff(): Promise<{ userId: number; role: string } | { error: NextResponse }> {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (role !== "admin" && role !== "member") return { error: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  return { userId: Number((session.user as { id?: string }).id), role };
}

/** Run a create that takes a new number; if someone else took that number at the same moment,
 *  try again with the next one (audit round 2). */
export async function retryOnNumberClash<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const clash = e instanceof Error && /Unique constraint/i.test(e.message) && /number/i.test(e.message);
      if (!clash || i >= tries - 1) throw e;
    }
  }
}

/** A new number: "Q" a sales quote (S-26-437), "J" a job by its kind (PM-26-4821, TWS-26-2614…),
 *  "PO" a purchase order (PO-2026-301, unchanged). See lib/quotes nextRefFor. */
export async function newNumber(prefix: "Q" | "J" | "PO", jobType?: string | null) {
  const year = new Date().getFullYear();
  if (prefix === "PO") {
    const used = (await prisma.purchaseOrder.findMany({ where: { number: { startsWith: `PO-${year}-` } }, select: { number: true } })).map(p => p.number);
    return nextNumber("PO", year, used);
  }
  const kind: RefKind = prefix === "Q" ? { kind: "quote" } : { kind: "job", jobType };
  const like = { startsWith: refPrefix(refPrefixOf(kind), year) };
  const used = prefix === "Q"
    ? (await prisma.quote.findMany({ where: { number: like }, select: { number: true } })).map(q => q.number)
    : (await prisma.job.findMany({ where: { number: like }, select: { number: true } })).map(j => j.number);
  return nextRefFor(kind, year, used);
}

/** Header fields from a body; only keys sent are changed. */
export function quoteFields(body: Record<string, unknown>) {
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const int = (v: unknown) => (v === "" || v == null ? null : Number.isInteger(Number(v)) ? Number(v) : null);
  const d: Record<string, unknown> = {};
  if (has("title") && text(body.title)) d.title = text(body.title);
  if (has("jobType") && JOB_TYPES.some(t => t.key === body.jobType)) d.jobType = body.jobType;
  if (has("entityId")) d.entityId = int(body.entityId);
  if (has("clientId")) d.clientId = int(body.clientId);
  if (has("opportunityId")) d.opportunityId = int(body.opportunityId);
  if (has("jobId")) d.jobId = int(body.jobId); // the build/job this quote is for (its accepted price becomes the job's)
  if (has("vatRate")) { const v = Number(body.vatRate); if (Number.isFinite(v) && v >= 0 && v <= 100) d.vatRate = v; }
  if (has("validUntil")) d.validUntil = typeof body.validUntil === "string" && body.validUntil ? new Date(body.validUntil) : null;
  if (has("terms")) d.terms = text(body.terms);
  if (has("internalNotes")) d.internalNotes = text(body.internalNotes);
  if (has("showSubtotals")) d.showSubtotals = !!body.showSubtotals;
  if (has("titlePage")) d.titlePage = !!body.titlePage;
  if (has("leaveOutTerms")) d.leaveOutTerms = !!body.leaveOutTerms;
  if (has("titleNote")) d.titleNote = typeof body.titleNote === "string" && body.titleNote.trim() ? body.titleNote.trim().slice(0, 1500) : null;
  if (has("pdfDetail") && (body.pdfDetail === "lines" || body.pdfDetail === "items")) d.pdfDetail = body.pdfDetail;
  if (has("sectionTypes")) { const t = readSectionTypes(body.sectionTypes); d.sectionTypes = t ? JSON.stringify(t) : null; }
  // Sales-quote boxes (a space's PDF layout)
  for (const k of ["customerPo", "paymentTerms", "shippingMethod", "shipTo"] as const) if (has(k)) d[k] = text(body[k]);
  if (has("dueDate")) { const t = typeof body.dueDate === "string" && body.dueDate ? new Date(body.dueDate) : null; d.dueDate = t && !isNaN(t.getTime()) ? t : null; }
  if (has("status") && (QUOTE_STATUSES as readonly string[]).includes(body.status as string)) d.status = body.status;
  return d;
}
