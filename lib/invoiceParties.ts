// Finance (6 Dec 2026): who a sales or purchase invoice is with, as a client or supplier record
// rather than just a typed name, and the due date from their payment terms.
import { prisma } from "@/lib/prisma";

export const DEFAULT_TERMS_DAYS = 30; // suppliers' invoices with no terms
export const DEFAULT_SALES_TERMS_DAYS = 0; // ours: due on receipt unless the client has terms (12 Dec 2026)
const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export type PartyLink = { clientId: number | null; supplierId: number | null; party: string; termsDays: number | null };

/** The due date: the issue date plus the terms. None set: ours (sales) are due on receipt, suppliers' in 30 days. */
export function dueFrom(issue: Date | null | undefined, termsDays: number | null | undefined, type: "sales" | "purchase" = "purchase") {
  if (!issue) return null;
  const d = new Date(issue);
  d.setUTCDate(d.getUTCDate() + (termsDays ?? (type === "sales" ? DEFAULT_SALES_TERMS_DAYS : DEFAULT_TERMS_DAYS)));
  return d;
}

/** Terms in days from a form value: a whole number 0–365, blank = none. undefined = not sent. */
export function termsOf(v: unknown): number | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 365 ? n : null;
}

/**
 * Works out who the invoice is with. A picked id wins (and the name follows the record); otherwise a
 * typed name that matches exactly one client (or billing name) / supplier is linked; otherwise it
 * stays as a typed name, to be linked later from "Names to link".
 */
export async function resolveParty(type: string, party: string | null | undefined, id?: unknown): Promise<PartyLink | { error: string }> {
  const pickedId = id === undefined || id === null || id === "" ? null : Number(id);
  if (pickedId !== null && !(Number.isInteger(pickedId) && pickedId > 0)) return { error: "That isn't a client or supplier" };
  if (type === "sales") {
    if (pickedId) {
      const c = await prisma.client.findUnique({ where: { id: pickedId }, select: { id: true, name: true, billingName: true, paymentTermsDays: true } });
      if (!c) return { error: "That client has gone: pick another" };
      return { clientId: c.id, supplierId: null, party: (party && party.trim()) || c.billingName || c.name, termsDays: c.paymentTermsDays };
    }
    const name = norm(party);
    if (!name) return { clientId: null, supplierId: null, party: "", termsDays: null };
    const all = await prisma.client.findMany({ select: { id: true, name: true, billingName: true, paymentTermsDays: true } });
    const hits = all.filter(c => norm(c.name) === name || norm(c.billingName) === name);
    return hits.length === 1
      ? { clientId: hits[0].id, supplierId: null, party: party!.trim(), termsDays: hits[0].paymentTermsDays }
      : { clientId: null, supplierId: null, party: party!.trim(), termsDays: null };
  }
  if (pickedId) {
    const s = await prisma.supplier.findUnique({ where: { id: pickedId }, select: { id: true, name: true, paymentTermsDays: true } });
    if (!s) return { error: "That supplier has gone: pick another" };
    return { clientId: null, supplierId: s.id, party: (party && party.trim()) || s.name, termsDays: s.paymentTermsDays };
  }
  const name = norm(party);
  if (!name) return { clientId: null, supplierId: null, party: "", termsDays: null };
  const hits = (await prisma.supplier.findMany({ select: { id: true, name: true, paymentTermsDays: true } })).filter(s => norm(s.name) === name);
  return hits.length === 1
    ? { clientId: null, supplierId: hits[0].id, party: party!.trim(), termsDays: hits[0].paymentTermsDays }
    : { clientId: null, supplierId: null, party: party!.trim(), termsDays: null };
}

/** The same name, ignoring case and spaces (for "Names to link"). */
export const sameName = (a: string | null | undefined, b: string | null | undefined) => norm(a) === norm(b) && norm(a) !== "";
export { norm as normName };
