import type { HireUnit } from "@/lib/kit";
// Phone apps stage 7 (9 Dec 2026): PMs and the office, from More. Ask the Hub, contacts, scanning a hire,
// snapping a supplier invoice, meetings and marketing sign-off. Lists from /api/staff-app/…; the rest uses
// the Hub's own routes, with the same checks as the website.

export type ContactKind = "show" | "venue" | "crew" | "supplier" | "client" | "staff";
export const CONTACT_LABELS: Record<ContactKind, string> = {
  show: "Show contacts", venue: "Venues", crew: "Crew", supplier: "Suppliers", client: "Clients", staff: "PSG staff",
};
export type ContactRow = { kind: ContactKind; key: string; name: string; role: string | null; org: string | null; phone: string | null; email: string | null };
export type Contacts = { q: string; results: ContactRow[]; kinds: ContactKind[] };

/** A phone number fit for tel:, or null if there aren't enough digits to ring. */
export function dialable(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const t = phone.trim();
  const digits = t.replace(/[^\d]/g, "");
  return digits.length < 6 ? null : (t.startsWith("+") ? "+" : "") + digits;
}

export type Meeting = { id: number; title: string; when: string; lengthMins: number; whereKind: string; whereText: string | null; videoLink: string | null; show: string | null; owner: string; invited: number };
export type Meetings = { meetings: Meeting[]; toVote: { id: number; title: string; owner: string; show: string | null; closesAt: string | null }[] };
export const WHERE: Record<string, string> = { teams: "Teams", zoom: "Zoom", in_person: "In person", phone: "Phone" };

export type MkPost = { id: number; batchId: number; title: string; caption: string | null; channel: string | null; scheduledAt: string | null; brand: string | null; show: string | null; pictures: number };
export type Marketing = { can: boolean; posts: MkPost[]; press: { id: number; headline: string; brand: string; embargoUntil: string | null }[]; newsletters: { id: number; subject: string; brand: string }[] };
export const CHANNEL: Record<string, string> = { linkedin: "LinkedIn", facebook: "Facebook", instagram: "Instagram", google_business: "Google", blog: "Blog", email: "Email", twitter: "X", tiktok: "TikTok" };

export type HireRow = { id: number; number: string; title: string; status: string; client: string | null; outDate: string | null; returnDate: string | null; toScan: number; outNow: number };
export type Rentals = { spaces: { slug: string; name: string; hires: HireRow[] }[] };
export type HireView = {
  hire: { id: number; number: string; title: string; status: string; clientName: string | null; outDate: string | null; returnDate: string | null; units?: HireUnit[] };
  progress: { toScan: number; ready: boolean; outNow: number; allBack: boolean; rows: { productId: number; name: string; fromUs: number; scanned: number; toScan: number; back: number; shelves: string[] }[] };
};

export type AskTurn = { role: "user" | "assistant"; content: string; sources?: { label: string; href: string }[] };

export type InvoiceFacts = { supplier: string | null; invoiceNumber: string | null; poNumber: string | null; issueDate: string | null; dueDate: string | null; net: number | null; vat: number | null; gross: number | null; summary: string | null };
export type InvoiceLine = { lineId: number; productionId: number; productionName: string; department: string; description: string; allocation: number; net: number; items: { expenseId: number; description: string; supplier: string | null; poNumber: string | null; committed: number }[] };
export type InvoiceSuggestion = { lineId: number; expenseId: number | null; lineLabel: string; expenseLabel: string | null; confidence: "high" | "medium" | "low"; reasons: string[] };
export type InvoiceRead = { facts: InvoiceFacts; suggestions: InvoiceSuggestion[]; duplicate: { invoiceNumber: string; lineLabel: string; expenseLabel: string } | null; lines: InvoiceLine[]; readError?: string };
