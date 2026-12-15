// Assets stage 5 (15 Dec 2026): the TWS view. A workshop machine is linked to its asset record (its
// inductions and safety checks stay on the machine, shown on the asset); TWS staff sign tools out of
// the tool cage and back on their own phones by scanning the label; a machine can only go to someone
// inducted on it, and not while it's out of use.
import { prisma } from "@/lib/prisma";
import { icSettings } from "@/lib/intercompany";
import { unavailableMachines } from "@/lib/equipment";
import { current, inducted, inductionStatus, STATUS_LABEL } from "@/lib/inductionsCore";
import { checkState, KIND_LABEL } from "@/lib/equipmentCore";
import { IssueInputError } from "@/lib/assetIssueCore";
import { logEvent, type AssetViewer } from "@/lib/assetsServer";

export async function twsEntityId() {
  return (await icSettings()).twsEntityId ?? null;
}

/** Why this machine can't go to this person, or null when it can. Typed names are matched to inductions by name. */
export async function machineBlock(assetId: number, person: { userId: number | null; personName: string }): Promise<string | null> {
  const a = await prisma.asset.findUnique({ where: { id: assetId }, select: { machine: { select: { id: true, name: true, entityId: true, needsInduction: true, archived: true } } } });
  const m = a?.machine;
  if (!m || m.archived) return null;
  const why = (await unavailableMachines(m.entityId))[m.id];
  if (why) return `${m.name} can't be used: ${why}`;
  if (!m.needsInduction) return null;
  const list = await prisma.machineInduction.findMany({
    where: { machineId: m.id, ...(person.userId ? { userId: person.userId } : { personName: { equals: person.personName.trim() } }) },
    select: { inductedAt: true, expiresAt: true, revokedAt: true },
  });
  const st = inductionStatus(current(list));
  if (inducted(st)) return null;
  return `${person.personName} isn't inducted on ${m.name} (${STATUS_LABEL[st].toLowerCase()}): a trainer records the induction in TWS › Safety first`;
}

/** Sign a tool out of the cage to yourself (no signature; it shows as signed out from the cage). */
export async function cageSignOut(assetId: number, v: AssetViewer) {
  const a = await prisma.asset.findUnique({ where: { id: assetId }, select: { id: true, number: true, name: true, status: true, entityId: true, issues: { where: { returnedAt: null }, select: { personName: true, userId: true } } } });
  if (!a) return null;
  if (a.entityId !== (await twsEntityId())) throw new IssueInputError("The tool cage is for The Workshop Stoke's kit");
  if (!["in_use", "spare"].includes(a.status)) throw new IssueInputError(`${a.number} isn't available: it's ${a.status === "repair" ? "in repair" : a.status === "lost" ? "lost or stolen" : a.status === "moved" ? "moved to Kit and stock" : "disposed"}`);
  if (a.issues.length) throw new IssueInputError(a.issues[0].userId === v.userId ? "You've already got it" : `${a.issues[0].personName} has it`);
  if (await prisma.assetOut.count({ where: { assetId: a.id, backAt: null } })) throw new IssueInputError(`${a.number} is out on a show`); // stage 8
  const user = await prisma.user.findUnique({ where: { id: v.userId ?? 0 }, select: { name: true, email: true } });
  const personName = user?.name || user?.email || v.name || "Someone";
  const block = await machineBlock(a.id, { userId: v.userId, personName });
  if (block) throw new IssueInputError(block);
  await prisma.assetIssue.create({ data: { assetId: a.id, userId: v.userId, personName, issuedById: v.userId, issuedByName: personName, cage: true, notes: "Tool cage" } });
  await prisma.asset.update({ where: { id: a.id }, data: { status: "in_use" } });
  await (await import("@/lib/assetStarters")).clearOnIssue(a.id, v);
  await logEvent(a.id, "issued", `Signed out from the tool cage by ${personName}`, v);
  return a;
}

/** Link (or unlink, machineId null) a workshop machine to its asset. The asset's own unrecorded checks
 *  are archived: the machine's checks count. */
export async function linkMachine(assetId: number, machineId: number | null, v: AssetViewer) {
  const a = await prisma.asset.findUnique({ where: { id: assetId }, select: { id: true, number: true, entityId: true, machineId: true } });
  if (!a) return null;
  if (machineId == null) {
    if (!a.machineId) return a;
    await prisma.asset.update({ where: { id: a.id }, data: { machineId: null } });
    await logEvent(a.id, "edited", "No longer linked to its workshop machine", v);
    return a;
  }
  const m = await prisma.machine.findUnique({ where: { id: machineId }, select: { id: true, name: true, entityId: true, asset: { select: { number: true } } } });
  if (!m) throw new IssueInputError("Pick a machine");
  if (m.entityId !== a.entityId) throw new IssueInputError("The machine belongs to another company");
  if (m.asset && m.asset.number !== a.number) throw new IssueInputError(`${m.name} is already linked to ${m.asset.number}`);
  await prisma.asset.update({ where: { id: a.id }, data: { machineId: m.id } });
  await prisma.machine.update({ where: { id: m.id }, data: { assetTag: a.number } });
  await prisma.assetCheck.updateMany({ where: { assetId: a.id, archived: false, records: { none: {} } }, data: { archived: true } });
  await logEvent(a.id, "edited", `Linked to the workshop machine ${m.name}: its inductions and safety checks count`, v);
  return a;
}

/** The machine side of an asset: who's inducted, its safety checks, and whether it can be used. */
export async function machinePanel(assetId: number, userId: number | null) {
  const a = await prisma.asset.findUnique({ where: { id: assetId }, select: { entityId: true, machine: { select: {
    id: true, name: true, needsInduction: true, entityId: true, outOfUseAt: true, outOfUseNote: true, entity: { select: { slug: true } },
    inductions: { where: { revokedAt: null }, select: { userId: true, personName: true, inductedAt: true, expiresAt: true, revokedAt: true }, orderBy: { inductedAt: "desc" } },
    checks: { select: { kind: true, label: true, firstDue: true, records: { orderBy: { doneAt: "desc" }, take: 1, select: { doneAt: true, passed: true, nextDue: true } } } },
  } } } });
  const [machines, tws] = await Promise.all([
    a ? prisma.machine.findMany({ where: { entityId: a.entityId, archived: false, OR: [{ asset: null }, { asset: { id: assetId } }] }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
    twsEntityId(),
  ]);
  const m = a?.machine;
  const base = { machines, cage: !!a && a.entityId === tws };
  if (!m) return { ...base, machine: null };
  const now = new Date();
  const people = new Map<string, { name: string; status: string }>();
  for (const i of m.inductions) {
    const k = i.userId ? `u${i.userId}` : `n${i.personName.toLowerCase()}`;
    if (!people.has(k)) people.set(k, { name: i.personName, status: inductionStatus(i, now) });
  }
  const mine = userId ? inductionStatus(current(m.inductions.filter(i => i.userId === userId)), now) : "none";
  const why = (await unavailableMachines(m.entityId))[m.id] ?? null;
  return {
    ...base,
    machine: {
      id: m.id, name: m.name, needsInduction: m.needsInduction, spaceSlug: m.entity.slug, unavailable: why, mine: STATUS_LABEL[mine], mineOk: !m.needsInduction || inducted(mine),
      inducted: [...people.values()].filter(p => p.status === "valid" || p.status === "due").map(p => ({ name: p.name, label: STATUS_LABEL[p.status as keyof typeof STATUS_LABEL] })),
      checks: m.checks.map(c => ({ name: c.kind === "other" && c.label ? c.label : KIND_LABEL[c.kind] ?? c.kind, ...(({ status, due }) => ({ status, due }))(checkState(c, c.records, now)) })),
    },
  };
}

/** The TWS cage: everything signed out from it now. */
export function cageOut(entityId: number) {
  return prisma.assetIssue.findMany({ where: { cage: true, returnedAt: null, asset: { entityId } }, select: { id: true, personName: true, issuedAt: true, asset: { select: { id: true, number: true, name: true } } }, orderBy: { issuedAt: "asc" } });
}
