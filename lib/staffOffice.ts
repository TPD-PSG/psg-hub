// Phone apps stage 7 (9 Dec 2026): PMs and the office, from More in the PSG Hub app. The lists the phone
// needs that the Hub had no route for: one contacts search with phone numbers, my meetings with the join
// link, marketing waiting for my sign-off, and the rentals spaces with hires to scan. Ask the Hub, scanning,
// snapping an invoice and approving use the Hub's own routes, with the same checks as the website.
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { canAccess, hiddenSectionsFor, parsePerms } from "@/lib/permissions";
import { companyLimit } from "@/lib/companyScope";
import { approvesBrand, brandWhere, postWhere, type MarketingUser } from "@/lib/marketing";
import { spacesFor } from "@/lib/spaces";
import { prepProgress } from "@/lib/rentals";
import { contactQuery, supplierWhere, CONTACT_KINDS, type ContactKind } from "@/lib/staffOfficeCore";

export type OfficeViewer = { id: number; role: string; mods: Set<string>; hidden: Set<string>; allProductions: boolean; limit: number[] | null };

/** PSG staff (admin or member), with their Hub areas. Null for anyone else. */
export async function officeViewer(): Promise<OfficeViewer | null> {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  const id = Number(u?.id), role = u?.role ?? "";
  if (!id || (role !== "admin" && role !== "member")) return null;
  const perms = parsePerms(u?.permissions ?? null);
  const mods = new Set(["productions", "venues", "crew", "suppliers", "bd", "marketing", "ask", "finance"].filter(m => canAccess(perms, m, role)));
  return { id, role, mods, hidden: hiddenSectionsFor(role, u?.permissions), allProductions: role === "admin" || !!perms?.allProductions, limit: role === "admin" ? null : await companyLimit(id) };
}

const has = (v: OfficeViewer, ...m: string[]) => m.some(x => v.mods.has(x));

export type ContactRow = { kind: ContactKind; key: string; name: string; role: string | null; org: string | null; phone: string | null; email: string | null };

/**
 * One search across the people a PM rings: show contacts (shows they can see, unless Contacts is hidden),
 * venues and their contacts, crew, suppliers, client contacts and PSG staff (email only: the Hub doesn't
 * share staff mobiles). Each group follows the same Hub area as on the website.
 */
export async function searchContacts(v: OfficeViewer, raw: string): Promise<{ q: string; results: ContactRow[]; kinds: ContactKind[] }> {
  const q = contactQuery(raw);
  const kinds = CONTACT_KINDS.filter(k =>
    k === "show" ? has(v, "productions") && !v.hidden.has("contacts")
      : k === "venue" ? has(v, "venues", "productions")
        : k === "crew" ? has(v, "crew", "productions")
          : k === "supplier" ? has(v, "suppliers")
            : k === "client" ? has(v, "bd", "productions")
              : true);
  if (!q) return { q: "", results: [], kinds };
  const like = { contains: q };
  const take = 8;
  const out: ContactRow[] = [];
  const row = (kind: ContactKind, key: string | number, name: string, role: string | null, org: string | null, phone: string | null, email: string | null) =>
    out.push({ kind, key: `${kind}:${key}`, name, role: role || null, org: org || null, phone: phone?.trim() || null, email: email?.trim() || null });

  if (kinds.includes("show")) {
    const shows: Record<string, unknown> = { archived: false };
    if (!v.allProductions) shows.team = { some: { userId: v.id } };
    if (v.limit) shows.entityId = { in: v.limit };
    const rows = await prisma.productionContact.findMany({
      where: { production: shows, OR: [{ name: like }, { company: like }, { role: like }] },
      select: { id: true, name: true, role: true, company: true, phone: true, email: true, production: { select: { name: true } } }, take, orderBy: { name: "asc" },
    });
    for (const c of rows) row("show", c.id, c.name, c.role, [c.company, c.production.name].filter(Boolean).join(" · "), c.phone, c.email);
  }
  if (kinds.includes("venue")) {
    const venues = await prisma.venue.findMany({ where: { name: like, OR: [{ phone: { not: null } }, { email: { not: null } }] }, select: { id: true, name: true, city: true, phone: true, email: true }, take, orderBy: { name: "asc" } });
    for (const x of venues) row("venue", `v${x.id}`, x.name, "Venue", x.city, x.phone, x.email);
    const people = await prisma.venueContact.findMany({ where: { OR: [{ name: like }, { role: like }, { venue: { name: like } }] }, select: { id: true, name: true, role: true, phone: true, email: true, venue: { select: { name: true } } }, take, orderBy: { name: "asc" } });
    for (const c of people) row("venue", c.id, c.name, c.role, c.venue.name, c.phone, c.email);
  }
  if (kinds.includes("crew")) {
    const crew = await prisma.crew.findMany({ where: { OR: [{ name: like }, { company: like }] }, select: { id: true, name: true, company: true, phone: true, email: true }, take, orderBy: { name: "asc" } });
    for (const c of crew) row("crew", c.id, c.name, "Crew", c.company, c.phone, c.email);
  }
  if (kinds.includes("supplier")) {
    const sup = await prisma.supplier.findMany({ where: supplierWhere(q), select: { id: true, name: true, contactName: true, phone: true, email: true }, take, orderBy: { name: "asc" } });
    for (const x of sup) row("supplier", x.id, x.name, "Supplier", x.contactName, x.phone, x.email);
  }
  if (kinds.includes("client")) {
    const cc = await prisma.contact.findMany({ where: { OR: [{ name: like }, { role: like }, { client: { name: like } }] }, select: { id: true, name: true, role: true, phone: true, email: true, client: { select: { name: true } } }, take, orderBy: { name: "asc" } });
    for (const c of cc) row("client", c.id, c.name, c.role, c.client.name, c.phone, c.email);
  }
  if (kinds.includes("staff")) {
    const staff = await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, name: like }, select: { id: true, name: true, email: true }, take, orderBy: { name: "asc" } });
    for (const u of staff) if (u.name) row("staff", u.id, u.name, "PSG staff", null, null, u.email);
  }
  return { q, results: out, kinds };
}

/** Meetings I'm in (owner or invited) that are fixed, from an hour ago to 60 days ahead, with the join link;
 *  and open polls waiting for my vote. Show meetings on a show's Meetings tab have no link, so aren't here. */
export async function myMeetings(v: OfficeViewer) {
  const mine = { OR: [{ ownerId: v.id }, { invitees: { some: { userId: v.id } } }] };
  const from = new Date(Date.now() - 3_600_000), to = new Date(Date.now() + 60 * 86_400_000);
  const fixed = await prisma.meetingPoll.findMany({
    where: { ...mine, status: "confirmed", confirmedSlotId: { not: null } },
    select: { id: true, title: true, lengthMins: true, whereKind: true, whereText: true, videoLink: true, confirmedSlotId: true, owner: { select: { name: true } }, production: { select: { name: true } }, slots: { select: { id: true, startAt: true } }, _count: { select: { invitees: true } } },
    take: 200,
  });
  const meetings = fixed.flatMap(p => {
    const at = p.slots.find(s => s.id === p.confirmedSlotId)?.startAt;
    if (!at || at < from || at > to) return [];
    return [{ id: p.id, title: p.title, when: at.toISOString(), lengthMins: p.lengthMins, whereKind: p.whereKind, whereText: p.whereText, videoLink: p.videoLink, show: p.production?.name ?? null, owner: p.owner.name, invited: p._count.invitees }];
  }).sort((a, b) => a.when.localeCompare(b.when));
  const open = await prisma.meetingPoll.findMany({
    where: { status: "open", invitees: { some: { userId: v.id } }, ownerId: { not: v.id }, votes: { none: { voterKey: `u:${v.id}` } } },
    select: { id: true, title: true, closesAt: true, owner: { select: { name: true } }, production: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 20,
  });
  return { meetings, toVote: open.map(p => ({ id: p.id, title: p.title, owner: p.owner.name, show: p.production?.name ?? null, closesAt: p.closesAt?.toISOString() ?? null })) };
}

/** Marketing waiting for my sign-off: this week's posts, press releases and newsletters for the brands I approve. */
export async function marketingWaiting(v: OfficeViewer) {
  if (!has(v, "marketing")) return { can: false, posts: [], press: [], newsletters: [] };
  const m: MarketingUser = { userId: v.id, admin: v.role === "admin", limit: v.limit };
  const approves = new Map<number, boolean>();
  const mayApprove = async (brandId: number | null) => {
    if (brandId == null) return false;
    if (!approves.has(brandId)) approves.set(brandId, await approvesBrand(m, brandId));
    return approves.get(brandId)!;
  };
  const posts = await prisma.marketingPost.findMany({
    where: { status: "in_batch", batchId: { not: null }, ...postWhere(m) },
    select: { id: true, batchId: true, title: true, caption: true, channel: true, scheduledAt: true, brandId: true, brand: { select: { name: true } }, production: { select: { name: true } }, _count: { select: { assets: true } } },
    orderBy: [{ scheduledAt: "asc" }, { id: "asc" }], take: 200,
  });
  const press = await prisma.marketingPressRelease.findMany({ where: { status: "draft", brand: brandWhere(m) }, select: { id: true, headline: true, embargoUntil: true, brandId: true, brand: { select: { name: true } } }, orderBy: { id: "desc" }, take: 50 });
  const letters = await prisma.marketingNewsletter.findMany({ where: { status: "draft", brand: brandWhere(m) }, select: { id: true, subject: true, brandId: true, brand: { select: { name: true } } }, orderBy: { id: "desc" }, take: 50 });
  const keep = async <T extends { brandId: number | null }>(rows: T[]) => { const o: T[] = []; for (const r of rows) if (await mayApprove(r.brandId)) o.push(r); return o; };
  return {
    can: true,
    posts: (await keep(posts)).map(p => ({ id: p.id, batchId: p.batchId!, title: p.title, caption: p.caption, channel: p.channel, scheduledAt: p.scheduledAt?.toISOString() ?? null, brand: p.brand?.name ?? null, show: p.production?.name ?? null, pictures: p._count.assets })),
    press: (await keep(press)).map(p => ({ id: p.id, headline: p.headline, brand: p.brand.name, embargoUntil: p.embargoUntil?.toISOString() ?? null })),
    newsletters: (await keep(letters)).map(n => ({ id: n.id, subject: n.subject, brand: n.brand.name })),
  };
}

/** The rentals spaces I can open, each with hires to prep (going out in 14 days, or late) and hires out to check in. */
export async function rentalsToScan(v: OfficeViewer) {
  const spaces = (await spacesFor({ id: v.id, role: v.role })).filter(s => s.kind === "rentals");
  const soon = new Date(Date.now() + 14 * 86_400_000);
  const out = [];
  for (const s of spaces) {
    const hires = await prisma.rentalHire.findMany({
      where: { entityId: s.id, OR: [{ status: "confirmed", outDate: { lte: soon } }, { status: "out" }] },
      select: { id: true, number: true, title: true, status: true, clientName: true, outDate: true, returnDate: true, lines: { select: { productId: true, quantity: true } }, subHires: { select: { productId: true, quantity: true, status: true } }, units: { select: { backAt: true, unit: { select: { productId: true } } } } },
      orderBy: { outDate: "asc" }, take: 100,
    });
    out.push({
      slug: s.slug, name: s.shortName ?? s.name,
      hires: hires.map(h => {
        const p = prepProgress(h.lines, h.subHires, h.units.map(u => ({ productId: u.unit.productId, back: !!u.backAt })));
        return { id: h.id, number: h.number, title: h.title, status: h.status, client: h.clientName, outDate: h.outDate?.toISOString().slice(0, 10) ?? null, returnDate: h.returnDate?.toISOString().slice(0, 10) ?? null, toScan: p.toScan, outNow: p.outNow };
      }),
    });
  }
  return { spaces: out };
}
