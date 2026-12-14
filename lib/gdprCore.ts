// GDPR (14 Dec 2026): find everything the Hub holds about one person by their email, download it, or erase
// it. Pure parts, shared with the tests. Money records (invoices, payments, pay, expenses) are kept: UK law
// says six years. An unsubscribe is kept too, so they're never emailed again.

/** Tables matched by email, what each is, and what erasing does to it. */
export const SOURCES = [
  { model: "user", label: "Hub login", erase: "anonymise" },
  { model: "crew", label: "Crew or freelancer record", erase: "anonymise" },
  { model: "staffProfile", label: "Workshop staff profile", erase: "anonymise" },
  { model: "crewSignup", label: "Crew sign-up form", erase: "delete" },
  { model: "contact", label: "Client contact", erase: "delete" },
  { model: "venueContact", label: "Venue contact", erase: "delete" },
  { model: "propertyContact", label: "Property contact", erase: "delete" },
  { model: "productionContact", label: "Show contact", erase: "delete" },
  { model: "jobContact", label: "Job contact", erase: "delete" },
  { model: "deliveryCrew", label: "Delivery crew", erase: "delete" },
  { model: "callSheetEntry", label: "Call sheet entry", erase: "delete" },
  { model: "marketingLead", label: "Marketing lead", erase: "delete" },
  { model: "marketingContact", label: "Marketing mailing list", erase: "delete" },
  { model: "marketingReviewRequest", label: "Review request", erase: "delete" },
  { model: "marketingMediaContact", label: "Press contact", erase: "delete" },
  { model: "meetingPollInvitee", label: "Meeting poll invite", erase: "delete" },
  { model: "meetingPollVote", label: "Meeting poll vote", erase: "delete" },
  { model: "recReference", label: "Job applicant's referee", erase: "delete" },
  { model: "staffFile", label: "Staff file", erase: "delete" },
  { model: "recApplicant", label: "Job application", erase: "delete" },
  { model: "userInvite", label: "Login invite", erase: "delete" },
  { model: "appSignInCode", label: "Phone app sign-in code", erase: "delete" },
  { model: "rentalEmailOptOut", label: "Unsubscribed from Rentals emails", erase: "keep" },
] as const;
export type SourceModel = (typeof SOURCES)[number]["model"];

export const cleanEmail = (v: unknown): string | null => {
  const e = typeof v === "string" ? v.trim().toLowerCase() : "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200 ? e : null;
};
/** Some fields hold several addresses ("a@x.com, b@y.com", client contacts): any of them counts. */
export const emailsIn = (a: unknown): string[] => (typeof a === "string" ? a.split(/[,;]/).map(x => x.trim().toLowerCase()).filter(Boolean) : []);
export const sameEmail = (a: unknown, b: string) => emailsIn(a).includes(b);
/** The other addresses on a shared field once theirs is taken out, or null when it was only theirs. */
export const withoutEmail = (a: unknown, b: string): string | null => {
  const rest = (typeof a === "string" ? a.split(/[,;]/).map(x => x.trim()).filter(Boolean) : []).filter(x => x.toLowerCase() !== b);
  return rest.length ? rest.join(", ") : null;
};

const SECRET = /password|secret|token|totp|recovery|hash|sealed|pushToken|teamsServiceUrl|teamsConversationId/i;
const FILE = /^(fileData|insuranceData|photoData|logoData|data)$/;

/** A record as it goes in a download: secrets left out, file contents replaced by a note. */
export function forExport(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (SECRET.test(k)) continue;
    if (FILE.test(k)) { if (v) out[k] = "(a file: ask for a copy separately)"; continue; }
    out[k] = v instanceof Date ? v.toISOString() : v;
  }
  return out;
}

export const REMOVED_NAME = "Removed person";
export const removedEmail = (kind: string, id: number) => `removed-${kind}-${id}@removed.invalid`;
