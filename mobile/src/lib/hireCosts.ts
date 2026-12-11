// A hire's costs to us on the phone (stage 7o): sub-hires and travel and stay, as the Hub's lib/hireCosts.

export type CostKind = "hotel" | "travel" | "mileage" | "per_diem" | "expense";
export const COST_KINDS: { value: CostKind; label: string }[] = [
  { value: "hotel", label: "Hotel" }, { value: "travel", label: "Travel" }, { value: "mileage", label: "Mileage" }, { value: "per_diem", label: "Per diem" }, { value: "expense", label: "Expense" },
];
/** Singular and plural of what a cost is counted in, as the Hub's. */
export const COST_UNIT: Record<CostKind, [string, string]> = { hotel: ["night", "nights"], travel: ["ticket", "tickets"], mileage: ["mile", "miles"], per_diem: ["day", "days"], expense: ["item", "items"] };
export const MILE_RATE = 0.55;
export const nights = (checkIn: string, checkOut: string) => Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);

export type HireCost = {
  id: number; kind: CostKind; what: string | null; description: string; crewId: number | null; who: string | null; date: string | null; endDate: string | null;
  quantity: number; unitCost: number; unitPrice: number | null; supplierName: string | null; reference: string | null; status: "needed" | "booked";
  crew: { id: number; name: string } | null; hotel: { id: number; name: string; city: string | null } | null;
};
export type CostsState = {
  costs: HireCost[]; total: number; toBook: number; people: { id: number; name: string }[];
  rooms: { crewId: number; name: string; role: string; checkIn: string; checkOut: string }[];
};

export type SubStatus = "needed" | "ordered" | "received" | "returned";
export type SubHire = {
  id: number; description: string; quantity: number; supplierName: string | null; cost: number | null; status: SubStatus;
  product: { id: number; name: string } | null; supplier: { id: number; name: string } | null;
};
/** A sub-hire's status, its chip and the next step (needed → ordered → received → returned). */
export const SUB_STATUS: Record<SubStatus, { label: string; tone: "plain" | "warn" | "ok"; next: SubStatus | null }> = {
  needed: { label: "Needed", tone: "warn", next: "ordered" },
  ordered: { label: "Ordered", tone: "plain", next: "received" },
  received: { label: "Received", tone: "ok", next: "returned" },
  returned: { label: "Returned", tone: "plain", next: null },
};
