// Storage (15 Dec 2026): the logo for a booking. A booking linked to one of our productions uses the
// show's logo; otherwise (a client's own show) the logo uploaded on the booking.
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_LOGO_BYTES = 5 * 1024 * 1024;

export function bookingLogoUrl(b: { id: number; logoAt?: Date | string | null; production?: { logoUrl?: string | null } | null }) {
  if (b.production?.logoUrl) return b.production.logoUrl;
  if (!b.logoAt) return null;
  return `/api/storage/bookings/${b.id}/logo?v=${new Date(b.logoAt).getTime()}`;
}
