// What GET /api/tenders/[id]/bid sends (stage 3), as the pages use it.
type Person = { id: number; name: string };
export type BuyerDoc = { id: number; name: string; mime: string; size: number; kind: string; version: string | null; receivedAt: string; readAt: string | null; uploadedBy: Person | null };
export type Question = {
  id: number; number: string; wording: string; weighting: number | null; wordLimit: number | null; charLimit: number | null; guidance: string | null;
  ownerId: number | null; owner: Person | null; dueAt: string | null; status: string; answer: string; libraryUsed: number[]; casesUsed: number[];
  check: { at: string; gaps: string[]; placeholders: number } | null; reviewerId: number | null; reviewer: Person | null; reviewNote: string | null;
  approvedBy: Person | null; approvedAt: string | null; versions: number; updatedAt: string;
};
export type LibItem = { id: number; title: string; topic: string; text: string; timesUsed: number; reviewedAt: string | null; status: string };
export type CaseItem = { id: number; title: string; okToName: boolean; audience: number | null; venue: string | null; sectors: string | null; text: string };
export type BidData = {
  documents: BuyerDoc[]; questions: Question[]; library: LibItem[]; cases: CaseItem[]; staff: Person[];
  hasCompanies: boolean; canApprove: boolean; full: boolean; me: number; reading: boolean;
};
export type ReadResult =
  | { at: string; ok: true; documentIds: number[]; questions: { number: string; wording: string; weighting: number | null; wordLimit: number | null; charLimit: number | null; guidance: string | null }[]; details: { closesAt: string | null; clarifyBy: string | null; awardCriteria: string | null; summary: string | null } }
  | { at: string; ok: false; error: string };

/** Send a change; the server answers with the whole bid. */
export async function sendBid(url: string, method: string, body: unknown, onData: (d: BidData) => void): Promise<string | null> {
  const res = await fetch(url, body instanceof FormData ? { method, body } : { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return d.error ?? "That didn't save";
  if ("questions" in d) onData(d);
  return null;
}
