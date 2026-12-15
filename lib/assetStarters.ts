// Assets stage 4 (15 Dec 2026): starters and leavers. Kit lists per role; kit set aside for a new
// starter from Recruitment before day one (and ticked on their onboarding checklist); what a leaver
// still has, which stops them being closed off.
import { prisma } from "@/lib/prisma";
import { londonToday } from "@/lib/today";
import { parseItems } from "@/lib/recruitmentCore";
import { kitFor, parseRoleKits, StarterInputError, type RoleKit } from "@/lib/assetStartersCore";
import { keepers } from "@/lib/assetChecks";
import { logEvent, type AssetViewer } from "@/lib/assetsServer";

const ROLE_KITS = "assets.roleKits";

export async function roleKits(): Promise<RoleKit[]> {
  return parseRoleKits((await prisma.setting.findUnique({ where: { key: ROLE_KITS } }))?.value);
}
export async function saveRoleKits(raw: unknown) {
  const k = parseRoleKits(raw);
  await prisma.setting.upsert({ where: { key: ROLE_KITS }, update: { value: JSON.stringify(k) }, create: { key: ROLE_KITS, value: JSON.stringify(k) } });
  return k;
}

/** Starters are names from Recruitment: admins and the asset keepers see them. */
export async function canSeeStarters(v: AssetViewer) {
  if (v.role === "admin") return true;
  return Object.values(await keepers()).some(ids => ids.includes(v.userId ?? -1));
}

/** Kit issued to someone and not back yet. */
export function kitOut(userId: number) {
  return prisma.assetIssue.findMany({ where: { userId, returnedAt: null }, select: { id: true, issuedAt: true, signedAt: true, asset: { select: { id: true, number: true, name: true } } }, orderBy: { issuedAt: "asc" } });
}

const SET_ASIDE_SELECT = { id: true, assetId: true, applicantId: true, personName: true, startDate: true, setByName: true, createdAt: true, asset: { select: { id: true, number: true, name: true, type: true, status: true } } } as const;

/** New starters with a signed offer starting from 30 days ago on, with their role's kit and what's set aside. */
export async function starters() {
  const from = new Date(`${londonToday()}T00:00:00Z`); from.setUTCDate(from.getUTCDate() - 30);
  const obs = await prisma.recOnboarding.findMany({ select: { applicantId: true, offerId: true, staffUserId: true, items: true, applicant: { select: { name: true, job: { select: { title: true, company: { select: { name: true, entityId: true } } } } } } } });
  const offers = await prisma.recOffer.findMany({ where: { id: { in: obs.map(o => o.offerId) }, startDate: { gte: from } }, select: { id: true, jobTitle: true, startDate: true } });
  const byId = new Map(offers.map(o => [o.id, o]));
  const [kits, asides, held] = await Promise.all([
    roleKits(),
    prisma.assetSetAside.findMany({ where: { applicantId: { in: obs.map(o => o.applicantId) } }, select: SET_ASIDE_SELECT }),
    prisma.assetIssue.findMany({ where: { returnedAt: null, userId: { in: obs.map(o => o.staffUserId).filter((x): x is number => x != null) } }, select: { userId: true, signedAt: true, asset: { select: { id: true, number: true, name: true } } } }),
  ]);
  return obs.filter(o => byId.has(o.offerId)).map(o => {
    const offer = byId.get(o.offerId)!;
    const kit = kitFor(offer.jobTitle, kits);
    return {
      applicantId: o.applicantId, name: o.applicant.name, jobTitle: offer.jobTitle, startDate: offer.startDate, company: o.applicant.job.company.name, entityId: o.applicant.job.company.entityId,
      staffUserId: o.staffUserId, role: kit?.role ?? null, kitList: kit?.items ?? [], kitTicked: !!parseItems(o.items).kit?.done,
      setAside: asides.filter(a => a.applicantId === o.applicantId),
      issued: held.filter(h => h.userId != null && h.userId === o.staffUserId).map(h => ({ ...h.asset, signedAt: h.signedAt })),
    };
  }).sort((a, b) => +a.startDate - +b.startDate);
}

/** Tick Kit and PPE on their onboarding checklist with what's set aside. */
async function noteOnChecklist(applicantId: number, v: AssetViewer) {
  const ob = await prisma.recOnboarding.findUnique({ where: { applicantId }, select: { items: true } });
  if (!ob) return;
  const list = await prisma.assetSetAside.findMany({ where: { applicantId }, select: { asset: { select: { number: true, name: true } } } });
  const items = parseItems(ob.items);
  if (!list.length && !items.kit?.note?.startsWith("Set aside in Assets")) return;
  items.kit = list.length
    ? { done: true, at: new Date().toISOString(), by: v.userId, note: `Set aside in Assets: ${list.map(l => `${l.asset.number} ${l.asset.name}`).join(", ")}` }
    : { done: false, at: new Date().toISOString(), by: v.userId, note: "" };
  await prisma.recOnboarding.update({ where: { applicantId }, data: { items: JSON.stringify(items) } });
}

/** Keep a spare asset for a new starter. */
export async function setAside(b: Record<string, unknown>, v: AssetViewer) {
  const applicantId = Number(b.applicantId), assetId = Number(b.assetId);
  const st = (await starters()).find(s => s.applicantId === applicantId);
  if (!st) throw new StarterInputError("That starter isn't on the list");
  const a = Number.isInteger(assetId) ? await prisma.asset.findUnique({ where: { id: assetId }, select: { id: true, number: true, status: true, issues: { where: { returnedAt: null }, select: { id: true } }, setAsides: { select: { personName: true } } } }) : null;
  if (!a) throw new StarterInputError("Pick an asset");
  if (a.issues.length) throw new StarterInputError(`${a.number} is issued to someone: get it back first`);
  if (a.setAsides.length) throw new StarterInputError(`${a.number} is already set aside for ${a.setAsides[0].personName}`);
  if (!["spare", "in_use"].includes(a.status)) throw new StarterInputError(`${a.number} isn't available (it's not in use or spare)`);
  await prisma.assetSetAside.create({ data: { assetId: a.id, applicantId, personName: st.name, startDate: st.startDate, setById: v.userId, setByName: v.name } });
  await prisma.asset.update({ where: { id: a.id }, data: { status: "spare" } });
  await logEvent(a.id, "moved", `Set aside for ${st.name}, starting ${st.startDate.toISOString().slice(0, 10)}`, v);
  await noteOnChecklist(applicantId, v);
}

export async function clearSetAside(id: number, v: AssetViewer, why = "no longer set aside") {
  const s = await prisma.assetSetAside.findUnique({ where: { id } });
  if (!s) return false;
  await prisma.assetSetAside.delete({ where: { id } });
  await logEvent(s.assetId, "moved", `${s.personName}: ${why}`, v);
  if (s.applicantId) await noteOnChecklist(s.applicantId, v);
  return true;
}

/** When a set-aside asset is issued (to them or anyone), it's no longer set aside. */
export async function clearOnIssue(assetId: number, v: AssetViewer) {
  const s = await prisma.assetSetAside.findUnique({ where: { assetId } });
  if (s) await clearSetAside(s.id, v, "issued");
}

/** Spare kit that can be set aside, for the picker. */
export function spareKit() {
  return prisma.asset.findMany({ where: { status: "spare", setAsides: { none: {} } }, select: { id: true, number: true, name: true, type: true, entityId: true }, orderBy: { number: "asc" } });
}

/** Everyone with kit out, for the leavers check. */
export async function peopleWithKit() {
  const open = await prisma.assetIssue.findMany({ where: { returnedAt: null }, select: { userId: true, personName: true, signedAt: true, asset: { select: { id: true, number: true, name: true } } }, orderBy: { personName: "asc" } });
  const users = await prisma.user.findMany({ where: { id: { in: open.map(o => o.userId).filter((x): x is number => x != null) } }, select: { id: true, deactivatedAt: true } });
  const off = new Set(users.filter(u => u.deactivatedAt).map(u => u.id));
  const map = new Map<string, { name: string; userId: number | null; deactivated: boolean; kit: { id: number; number: string; name: string; signed: boolean }[] }>();
  for (const o of open) {
    const k = o.userId != null ? `u${o.userId}` : `n${o.personName.toLowerCase()}`;
    if (!map.has(k)) map.set(k, { name: o.personName, userId: o.userId, deactivated: o.userId != null && off.has(o.userId), kit: [] });
    map.get(k)!.kit.push({ ...o.asset, signed: !!o.signedAt });
  }
  return [...map.values()];
}
