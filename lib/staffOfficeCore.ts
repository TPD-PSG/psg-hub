// Phone apps stage 7 (9 Dec 2026): the rules behind the office tools in the PSG Hub app, kept free of the
// database so the tests can check them.

export const CONTACT_KINDS = ["show", "venue", "crew", "supplier", "client", "staff"] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

export const CONTACT_LABELS: Record<ContactKind, string> = {
  show: "Show contacts", venue: "Venues", crew: "Crew", supplier: "Suppliers", client: "Clients", staff: "PSG staff",
};

/** A search needs two letters or more; extra spaces are tidied, and it's cut to 60. */
export function contactQuery(raw: unknown): string {
  const q = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  return q.length >= 2 ? q : "";
}

/** A phone number fit for tel: (digits and a leading +), or null if there aren't enough digits to ring. */
export function dialable(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const t = phone.trim();
  const digits = t.replace(/[^\d]/g, "");
  if (digits.length < 6) return null;
  return (t.startsWith("+") ? "+" : "") + digits;
}
