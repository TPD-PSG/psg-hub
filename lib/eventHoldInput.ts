// Events stage 2.6: reading a venue hold from a form. venueId picks a venue in the Hub's list (its name comes with it).
import { prisma } from "@/lib/prisma";
import { HOLD_STATUS } from "@/lib/eventsCore";

const day = (x: unknown) => (x === null || x === "" ? null : typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x)) ? new Date(`${x}T12:00:00Z`) : undefined);

export async function readHold(b: Record<string, unknown>, partial: boolean): Promise<{ error: string } | { data: Record<string, unknown> }> {
  const d: Record<string, unknown> = {};
  if (b.venueId !== undefined && b.venueId !== null && b.venueId !== "") {
    const v = await prisma.venue.findUnique({ where: { id: Number(b.venueId) || 0 }, select: { id: true, name: true } });
    if (!v) return { error: "That venue isn't in the list" };
    d.venueId = v.id; d.venueName = v.name;
  } else if (b.venueName !== undefined) {
    const n = typeof b.venueName === "string" ? b.venueName.trim().slice(0, 160) : "";
    if (!n) return { error: "Which venue?" };
    d.venueId = null; d.venueName = n;
  } else if (!partial) return { error: "Which venue?" };
  if (b.forWhat !== undefined || !partial) {
    const f = typeof b.forWhat === "string" ? b.forWhat.trim().slice(0, 200) : "";
    if (!f) return { error: "Say what it's held for" };
    d.forWhat = f;
  }
  for (const k of ["heldDate", "expiresAt"] as const) {
    if (b[k] === undefined) continue;
    const v = day(b[k]);
    if (v === undefined) return { error: "Dates need to be real dates" };
    d[k] = v;
  }
  if (b.status !== undefined) {
    if (typeof b.status !== "string" || !(b.status in HOLD_STATUS)) return { error: "That status isn't one we use" };
    d.status = b.status;
  }
  if (b.notes !== undefined) d.notes = typeof b.notes === "string" ? b.notes.trim().slice(0, 1000) || null : null;
  for (const k of ["enquiryId", "eventRecordId"] as const) if (b[k] !== undefined) d[k] = Number(b[k]) > 0 ? Number(b[k]) : null;
  return { data: d };
}
