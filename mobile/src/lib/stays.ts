// Crew booking accommodation for office staff (stage 7g, 10 Dec 2026): the hotels on a booking and who's
// staying, as the website's Accommodation section. Uses the Hub's own routes, /api/crew/plans/{id}/accommodation.
// The crew's own view of their hotel is "Your stays" (stage 3); they never see rates.

export type StayRow = { id?: number; pickId: number; checkIn: string; checkOut: string; bookingRef: string | null; ratePerNight: number | null };
export type HotelBlock = {
  id: number; hotelId: number | null; breakfast: boolean; vanParking: boolean; notes: string | null; paidBy: "us" | "client" | null;
  hotel: { name: string; phone: string | null; address: string | null; city: string | null; postcode: string | null };
  inDirectory: boolean; stays: StayRow[];
};
export type StayPerson = { pickId: number; name: string; role: string; hotel: string | null };
export type DirHotel = { id: number; name: string; city: string | null; postcode: string | null };
export type Accommodation = {
  blocks: HotelBlock[]; people: StayPerson[]; hotels: DirHotel[];
  totals: { us: number; client: number; unsaid: number; nights: number };
  firstDay: string | null; lastDay: string | null; canEdit: boolean;
};

export const PAID_BY = { us: "We pay", client: "Client pays" } as const;
export const stayKey = (planId: string | number) => `crew-plan-stays-${planId}`;

const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const at = (d: string) => Date.parse(`${d}T00:00:00Z`);
/** Nights between check-in and check-out (YYYY-MM-DD), as the Hub counts them. */
export const nights = (a: string, b: string) => Math.round((at(b) - at(a)) / 86400000);
export const addDays = (d: string, n: number) => toDay(at(d) + n * 86400000);

/** A new stay: the night before the booking's first day to its last day, as the website starts one. */
export function newStay(pickId: number, firstDay: string | null, lastDay: string | null): StayRow {
  const today = toDay(Date.now());
  const checkIn = firstDay ? addDays(firstDay, -1) : today;
  const end = lastDay ?? firstDay ?? today;
  return { pickId, checkIn, checkOut: end > checkIn ? end : addDays(checkIn, 1), bookingRef: null, ratePerNight: null };
}

export const stayCost = (s: StayRow) => (s.ratePerNight == null ? null : Math.round(s.ratePerNight * nights(s.checkIn, s.checkOut) * 100) / 100);
export const hotelPlace = (h: { address: string | null; city: string | null; postcode: string | null }) =>
  [h.address, h.city, h.postcode].filter(Boolean).join(", ");
