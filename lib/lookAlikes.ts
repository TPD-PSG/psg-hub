// Duplicate check (14 Dec 2026): look-alike venues, suppliers and contacts from the database.
import { prisma } from "./prisma";
import { NOT_SAME_KEY, contactLookAlike, pairsOf, supplierLookAlike, venueLookAlike, type ContactLike, type LookAlikeKind } from "./lookAlikeCore";

const MAX_NOT_SAME = 5000;

export async function notSame(kind: LookAlikeKind): Promise<Set<string>> {
  const row = await prisma.setting.findUnique({ where: { key: NOT_SAME_KEY(kind) } });
  try { const v = JSON.parse(row?.value ?? "[]"); return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []); } catch { return new Set(); }
}

export async function markNotSame(kind: LookAlikeKind, x: number, y: number) {
  const key = x < y ? `${x}:${y}` : `${y}:${x}`;
  const set = await notSame(kind);
  set.add(key);
  const value = JSON.stringify([...set].slice(-MAX_NOT_SAME));
  await prisma.setting.upsert({ where: { key: NOT_SAME_KEY(kind) }, update: { value }, create: { key: NOT_SAME_KEY(kind), value } });
}

export type Side = { id: number; name: string; line: string; href: string };
export type Pair = { why: string; a: Side; b: Side };

export async function lookAlikePairs(kind: LookAlikeKind): Promise<Pair[]> {
  const skip = await notSame(kind);
  if (kind === "venues") {
    const venues = await prisma.venue.findMany({ select: { id: true, name: true, city: true, postcode: true, aliases: true, type: true }, take: 20000 });
    const side = (v: (typeof venues)[number]): Side => ({ id: v.id, name: v.name, line: [v.city, v.postcode, v.type].filter(Boolean).join(" · "), href: `/venues?open=${v.id}` });
    return pairsOf(venues, venueLookAlike, skip).map(p => ({ why: p.why, a: side(p.a), b: side(p.b) }));
  }
  if (kind === "suppliers") {
    const sups = await prisma.supplier.findMany({ select: { id: true, name: true, email: true, phone: true, category: true }, take: 20000 });
    const side = (s: (typeof sups)[number]): Side => ({ id: s.id, name: s.name, line: [s.category, s.email, s.phone].filter(Boolean).join(" · "), href: `/suppliers?open=${s.id}` });
    return pairsOf(sups, supplierLookAlike, skip).map(p => ({ why: p.why, a: side(p.a), b: side(p.b) }));
  }
  // Contacts: client contacts and venue contacts together. Ids are kept apart: venue contacts are negative.
  const [cc, vc] = await Promise.all([
    prisma.contact.findMany({ select: { id: true, name: true, email: true, phone: true, role: true, client: { select: { id: true, name: true } } }, take: 20000 }),
    prisma.venueContact.findMany({ select: { id: true, name: true, email: true, phone: true, role: true, venue: { select: { id: true, name: true } } }, take: 20000 }),
  ]);
  type C = ContactLike & { line: string; href: string };
  const list: C[] = [
    ...cc.map(c => ({ id: c.id, name: c.name, email: c.email, phone: c.phone, where: `client:${c.client.id}`, line: [c.role, c.client.name].filter(Boolean).join(" at "), href: `/clients/${c.client.id}` })),
    ...vc.map(c => ({ id: -c.id, name: c.name, email: c.email, phone: c.phone, where: `venue:${c.venue.id}`, line: [c.role, c.venue.name].filter(Boolean).join(" at "), href: `/venues?open=${c.venue.id}` })),
  ];
  const side = (c: C): Side => ({ id: c.id, name: c.name, line: c.line, href: c.href });
  return pairsOf(list, contactLookAlike, skip).map(p => ({ why: p.why, a: side(p.a), b: side(p.b) }));
}
