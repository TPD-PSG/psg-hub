// Rooming lists (14 Dec 2026): one per hotel, to send to the hotel. Who's staying, which room type,
// in and out, and how many rooms each night. No costs or payment. Pure, so the test runs it.
export type RoomRow = { hotelId: number; guest: string; roomType: string | null; checkIn: string; checkOut: string; ref: string | null; notes: string | null };
const day = (iso: string) => iso.slice(0, 10);
const DAY = 86_400_000;

export function nightsOf(checkIn: string, checkOut: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${day(checkIn)}T00:00:00Z`), end = Date.parse(`${day(checkOut)}T00:00:00Z`); t < end && out.length < 400; t += DAY) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** Each hotel's list, guests by check-in then name, with rooms needed each night. */
export function roomingLists(rows: RoomRow[]) {
  const by = new Map<number, RoomRow[]>();
  for (const r of rows) by.set(r.hotelId, [...(by.get(r.hotelId) ?? []), r]);
  return [...by.entries()].map(([hotelId, list]) => {
    const guests = [...list].sort((a, b) => day(a.checkIn).localeCompare(day(b.checkIn)) || a.guest.localeCompare(b.guest)).map(g => ({ ...g, nights: nightsOf(g.checkIn, g.checkOut).length }));
    const perNight = new Map<string, number>();
    for (const g of guests) for (const n of nightsOf(g.checkIn, g.checkOut)) perNight.set(n, (perNight.get(n) ?? 0) + 1);
    const nights = [...perNight.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([night, rooms]) => ({ night, rooms }));
    return { hotelId, guests, nights, roomNights: nights.reduce((a, n) => a + n.rooms, 0) };
  });
}
