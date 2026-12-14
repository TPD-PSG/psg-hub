// Production riders (14 Dec 2026): server-side pieces shared by the Rider tab's API, sending and the
// venue's no-login link.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { NEED_FIELDS } from "@/lib/fitCheckCore";
import { cleanContactPicks, cleanCrewCalls, fromRow, nextVersion, readJson, resolveContacts, riderForVenue, type ContactOption } from "@/lib/riderCore";

/** Everyone who can go on the tour contact list: the show's Contacts, then its PSG team. */
export async function contactOptions(productionId: number): Promise<ContactOption[]> {
  const [contacts, team] = await Promise.all([
    prisma.productionContact.findMany({ where: { productionId }, select: { id: true, name: true, company: true, role: true, email: true, phone: true }, orderBy: [{ section: "asc" }, { sortOrder: "asc" }] }),
    prisma.productionTeam.findMany({ where: { productionId, user: { deactivatedAt: null } }, select: { user: { select: { id: true, name: true, email: true, mobile: true } } } }),
  ]);
  return [
    ...contacts.map(c => ({ key: `contact:${c.id}`, group: "Contacts" as const, name: c.name, role: c.role, company: c.company, email: c.email, phone: c.phone })),
    ...team.map(t => ({ key: `user:${t.user.id}`, group: "PSG team" as const, name: t.user.name, role: null, company: "Production Solutions Group", email: t.user.email, phone: t.user.mobile })),
  ];
}

export const NEEDS_SELECT = Object.fromEntries([...NEED_FIELDS.map(f => [f.key, true]), ["notes", true]]);

export const TOKEN_RE = /^[A-Za-z0-9_-]{20,80}$/;
export const newToken = () => crypto.randomBytes(24).toString("base64url");

/** One venue's rider, everything its PDF and link need. */
export async function venueRider(riderVenueId: number) {
  const rv = await prisma.riderVenue.findUnique({
    where: { id: riderVenueId },
    include: {
      tourStop: { select: { venue: { select: { name: true, city: true } } } },
      rider: { include: { production: { select: { id: true, name: true, logoUrl: true, archived: true, venue: true, venueRef: { select: { name: true, city: true } } } } } },
    },
  });
  if (!rv) return null;
  const p = rv.rider.production;
  const [options, needs] = await Promise.all([
    contactOptions(p.id),
    prisma.productionFitNeeds.findUnique({ where: { productionId: p.id }, select: NEEDS_SELECT }),
  ]);
  let calls = null;
  try { calls = rv.crewCalls ? cleanCrewCalls(readJson(rv.crewCalls, [])) : null; } catch { calls = null; }
  const place = rv.tourStop?.venue ?? p.venueRef ?? null;
  return {
    rv, production: p,
    venueName: place?.name ?? p.venue ?? "The venue",
    rider: riderForVenue(fromRow(rv.rider), { crewCalls: calls }),
    venueNotes: readJson<Record<string, string>>(rv.notes, {}),
    contacts: resolveContacts(cleanContactPicks(readJson(rv.rider.contactKeys, [])), options),
    needs: needs as Record<string, unknown> | null,
    nextVersion: nextVersion(rv.rider),
  };
}
