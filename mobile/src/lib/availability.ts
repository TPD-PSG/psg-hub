// Phone apps stage 7c (11 Dec 2026): what's free. Kit uses the rentals space's own availability route (the
// one the hire page uses); storage uses /api/staff-app/storage.
import { dayLabel } from "@/lib/format";

export type KitDay = { day: string; held: number; pencilled: number; free: number };
export type KitProduct = { id: number; name: string; category: string | null; owned: number; held: number; pencilled: number; free: number; byDay: KitDay[] };
export type KitHire = { id: number; number: string; title: string; status: string; holds: boolean; outDate: string | null; returnDate: string | null; productIds: number[] };
export type KitAvailability = { from: string; to: string; products: KitProduct[]; hires: KitHire[] };

export type StorageBooking = { id: number; number: string; status: string; statusLabel: string; firm: boolean; who: string | null; startDate: string | null; endDate: string | null };
export type StorageSpaceRow = { id: number; code: string; kind: string; kindLabel: string; state: "free" | "pencilled" | "booked" | "out"; outOfUseReason: string | null; bookings: StorageBooking[] };
export type StorageFree = { from: string; to: string | null; spaces: StorageSpaceRow[] };

export const STORAGE_STATE: Record<StorageSpaceRow["state"], { label: string; tone: "ok" | "warn" | "danger" | "plain" }> = {
  free: { label: "Free", tone: "ok" }, pencilled: { label: "Pencilled", tone: "warn" }, booked: { label: "Booked", tone: "danger" }, out: { label: "Out of use", tone: "plain" },
};

export const HIRE_STATUS: Record<string, string> = { quote: "Pencilled (quote)", confirmed: "Confirmed", out: "Out", returned: "Returned", cancelled: "Cancelled" };

/** "Mon 14 Dec" from a YYYY-MM-DD day, read as a calendar day (no time zone shift). */
export const dayText = (d: string | null) => (d ? dayLabel(new Date(`${d.slice(0, 10)}T12:00:00`)) : "");

/** "12 Dec to 3 Mar", or "from 12 Dec, rolling" when there's no end. */
export const spanText = (from: string | null, to: string | null) => (to ? `${dayText(from)} to ${dayText(to)}` : `from ${dayText(from)}, rolling`);

/** A YYYY-MM-DD day n days after another. */
export function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Days between two YYYY-MM-DD days, counting both. */
export const daysIn = (from: string, to: string) => Math.round((+new Date(`${to}T12:00:00`) - +new Date(`${from}T12:00:00`)) / 86_400_000) + 1;

// ── Storage items (stage 7c, 11 Dec 2026): the Hub's own /api/storage routes ──────────────────────
export const ITEM_KINDS = { scenery: "Scenery", props: "Props", soft: "Soft goods", costume: "Costume", kit: "Kit", other: "Other" } as const;
export type ItemKind = keyof typeof ITEM_KINDS;
export const CONDITIONS = { good: "Good", marked: "Marked", damaged: "Damaged", unchecked: "Not checked yet" } as const;
export type Condition = keyof typeof CONDITIONS;
export const CONDITION_TONE: Record<string, "ok" | "warn" | "danger" | "plain"> = { good: "ok", marked: "warn", damaged: "danger", unchecked: "plain" };
export const MOVE_LABEL: Record<string, string> = { in: "In", out: "Out", back: "Back in" };
export const MAX_ITEM_PHOTOS = 6;

export type ItemSpace = { id: number; code: string; kind: string; stackedOnId: number | null };
export type StorageItem = {
  id: number; code: string; bookingId: number; spaceId: number | null; position: string | null; name: string; kind: string; quantity: number;
  lengthMm: number | null; widthMm: number | null; heightMm: number | null; weightKg: number | null; clientRef: string | null; value: number | null;
  condition: string; conditionNote: string | null; highUnitOk: boolean; status: "in" | "out"; notes: string | null; checkedInAt: string;
  space: ItemSpace | null; photos: { id: number }[];
  booking: { id: number; number: string; status: string; client: { id: number; name: string } | null; contactName: string | null; production: { name: string } | null };
};
export type ItemList = { items: StorageItem[]; counts: { in: number; out: number } };
export type ItemView = {
  item: StorageItem; spaces: ItemSpace[]; canEdit: boolean;
  moves: { condition: string | null; move: { id: number; direction: string; date: string; staff: number; hours: number; signedBy: string | null; createdBy: { name: string | null } | null } }[];
};
export type BookingRow = { id: number; number: string; status: string; startDate: string; endDate: string | null; contactName: string | null; forWhat: string | null; client: { name: string } | null; production: { name: string } | null; spaces: { space: ItemSpace }[] };
export type BookingItems = { booking: { id: number; number: string; status: string; client: { name: string } | null; contactName: string | null; spaces: { space: ItemSpace }[] }; block: string | null };

// A storage booking's status, as the website says it
export const BOOKING_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "plain" }> = {
  pencil: { label: "Pencil", tone: "warn" }, quote: { label: "Quote sent", tone: "warn" }, confirmed: { label: "Confirmed", tone: "ok" },
  live: { label: "Live", tone: "ok" }, ending: { label: "Notice given", tone: "danger" }, ended: { label: "Ended", tone: "plain" }, cancelled: { label: "Cancelled", tone: "plain" },
};
export const SPACE_KIND: Record<string, string> = { container40: "40ft container", container20: "20ft container", bay: "Bay", racking: "Racking", cage: "Cage" };
export const CURRENT = ["confirmed", "live", "ending"];
export type BookingDetail = {
  booking: Omit<BookingRow, "spaces" | "client"> & {
    billTo: string | null; contactEmail: string | null; minWeeks: number | null; noticeWeeks: number | null; depositWeeks: number | null; notes: string | null;
    depositClearedAt: string | null; liveAt: string | null; noticeGivenAt: string | null; client: { id: number; name: string; billingEmail: string | null } | null;
    spaces: { spaceId: number; weeklyRate: number; space: ItemSpace }[];
  };
  clashes: unknown[];
};
export type BookingStock = {
  block: string | null; items: StorageItem[];
  moves: { id: number; direction: string; date: string; staff: number; hours: number; note: string | null; finishedAt: string | null; createdBy: { name: string | null } | null; items: { itemId: number }[] }[];
};

export const whoFor = (b: { client: { name: string } | null; contactName: string | null }) => b.client?.name ?? b.contactName ?? "No client";

export function sizeText(i: { lengthMm: number | null; widthMm: number | null; heightMm: number | null; weightKg: number | null }) {
  const dims = [i.lengthMm, i.widthMm, i.heightMm].filter((n): n is number => n != null);
  return [dims.length ? `${dims.join(" × ")} mm` : null, i.weightKg != null ? `${i.weightKg.toLocaleString("en-GB", { maximumFractionDigits: 1 })} kg` : null].filter(Boolean).join(" · ");
}

/** What a storage label's QR holds (the item's Hub page) or a typed code, as the item code. */
export function itemCodeFrom(scanned: string) {
  const raw = scanned.trim();
  const m = /\/storage\/items\/([^/?#]+)/.exec(raw);
  return m ? decodeURIComponent(m[1]) : raw;
}
