// Assets stage 3 (15 Dec 2026): issuing kit to people, signing for it under the use policy, handing it
// on and getting it back. Any staff can issue and return; only the person themselves signs later in
// the Hub (or signs on the issuer's screen on the day).
import { prisma } from "@/lib/prisma";
import { onRegister } from "@/lib/assetsCore";
import { DEFAULT_POLICY, IssueInputError, isReturnCondition, parseSigning, RETURN_CONDITIONS } from "@/lib/assetIssueCore";
import { logEvent, type AssetViewer } from "@/lib/assetsServer";

export const ISSUE_SELECT = {
  id: true, assetId: true, userId: true, personName: true, issuedAt: true, issuedByName: true, dueBack: true, notes: true, signedAt: true, cage: true,
  returnedAt: true, returnedByName: true, returnCondition: true, returnNotes: true, policy: { select: { version: true } },
} as const;

/** The use policy in force; the first time, Claude's draft goes in as version 1. */
export async function currentPolicy() {
  const p = await prisma.assetPolicy.findFirst({ orderBy: { version: "desc" } });
  if (p) return p;
  return prisma.assetPolicy.upsert({ where: { version: 1 }, update: {}, create: { version: 1, text: DEFAULT_POLICY, publishedByName: "First draft (Claude)" } });
}

export async function publishPolicy(text: unknown, v: AssetViewer) {
  const t = typeof text === "string" ? text.trim() : "";
  if (t.length < 50) throw new IssueInputError("The policy needs some words in it");
  if (t.length > 30_000) throw new IssueInputError("30,000 characters at most");
  const now = await currentPolicy();
  if (now.text.trim() === t) throw new IssueInputError("Nothing has changed");
  return prisma.assetPolicy.create({ data: { version: now.version + 1, text: t, publishedById: v.userId, publishedByName: v.name } });
}

const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null);
const txt = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) || null : null);

async function openIssue(assetId: number) {
  return prisma.assetIssue.findFirst({ where: { assetId, returnedAt: null }, orderBy: { id: "desc" } });
}

/** Give it back (condition: good, damaged or faulty). Damaged or faulty kit goes to In repair; good goes to Spare. */
export async function returnAsset(assetId: number, b: Record<string, unknown>, v: AssetViewer, opts: { handOn?: boolean } = {}) {
  const open = await openIssue(assetId);
  if (!open) throw new IssueInputError("It isn't issued to anyone");
  const cond = b.condition == null || b.condition === "" ? "good" : b.condition;
  if (!isReturnCondition(cond)) throw new IssueInputError("Pick its condition");
  const notes = txt(b.notes, 1000);
  if (cond !== "good" && !notes) throw new IssueInputError("Say what's wrong with it");
  await prisma.assetIssue.update({ where: { id: open.id }, data: { returnedAt: new Date(), returnedById: v.userId, returnedByName: v.name, returnCondition: cond, returnNotes: notes } });
  if (!opts.handOn) await prisma.asset.update({ where: { id: assetId }, data: { status: cond === "good" ? "spare" : "repair" } });
  await logEvent(assetId, "returned", `Returned by ${open.personName}: ${RETURN_CONDITIONS[cond].toLowerCase()}${notes ? `, ${notes}` : ""}`, v);
  return open;
}

/** Issue to a Hub login (userId) or a person by name. `handOn` takes it back from whoever has it first.
 *  If they sign now (on this screen), signature + agreed. */
export async function issueAsset(assetId: number, b: Record<string, unknown>, v: AssetViewer) {
  const asset = await prisma.asset.findUnique({ where: { id: assetId }, select: { id: true, status: true } });
  if (!asset) return null;
  if (!onRegister(asset.status) || asset.status === "lost") throw new IssueInputError("Disposed, moved, lost or stolen kit can't be issued");
  if (await prisma.assetOut.count({ where: { assetId: asset.id, backAt: null } })) throw new IssueInputError("It's out on a show: scan it back first");
  let userId: number | null = null, personName = txt(b.personName, 120);
  if (b.userId != null && b.userId !== "") {
    const u = await prisma.user.findUnique({ where: { id: Number(b.userId) || 0 }, select: { id: true, name: true, email: true, deactivatedAt: true } });
    if (!u || u.deactivatedAt) throw new IssueInputError("Pick someone who can sign in to the Hub, or type a name");
    userId = u.id; personName = u.name || u.email;
  }
  if (!personName) throw new IssueInputError("Who is it going to?");
  const signature = parseSigning(b, false);
  // Stage 5: a workshop machine only goes to someone inducted on it, and not while it's out of use
  const block = await (await import("@/lib/assetTws")).machineBlock(assetId, { userId, personName });
  if (block) throw new IssueInputError(block);
  const open = await openIssue(assetId);
  if (open) {
    if (!b.handOn) throw new IssueInputError(`${open.personName} has it: hand it on, or return it first`);
    if (open.userId === userId && open.personName === personName) throw new IssueInputError(`${personName} already has it`);
    await returnAsset(assetId, { condition: "good", notes: `handed on to ${personName}` }, v, { handOn: true });
  }
  const policy = signature ? await currentPolicy() : null;
  const issue = await prisma.assetIssue.create({
    data: { assetId, userId, personName, issuedById: v.userId, issuedByName: v.name, dueBack: day(b.dueBack), notes: txt(b.notes, 1000), signature, signedAt: signature ? new Date() : null, policyId: policy?.id ?? null },
    select: ISSUE_SELECT,
  });
  await prisma.asset.update({ where: { id: assetId }, data: { status: "in_use" } });
  await (await import("@/lib/assetStarters")).clearOnIssue(assetId, v); // stage 4
  await logEvent(assetId, "issued", `Issued to ${personName}${signature ? `, signed for under use policy v${policy!.version}` : ", to sign for in the Hub"}`, v);
  return issue;
}

/** The person signs for kit issued to them (their own login only). */
export async function signIssue(issueId: number, b: Record<string, unknown>, v: AssetViewer) {
  const i = await prisma.assetIssue.findUnique({ where: { id: issueId } });
  if (!i || i.returnedAt) return null;
  if (i.userId !== v.userId) throw new IssueInputError("Only the person it's issued to can sign for it");
  if (i.signedAt) throw new IssueInputError("Already signed for");
  const signature = parseSigning(b, true)!;
  const policy = await currentPolicy();
  await prisma.assetIssue.update({ where: { id: issueId }, data: { signature, signedAt: new Date(), policyId: policy.id } });
  await logEvent(i.assetId, "issued", `${i.personName} signed for it under use policy v${policy.version}`, v);
  return i.assetId;
}

/** Everything a person has now. */
export async function kitHeldBy(userId: number) {
  return prisma.assetIssue.findMany({
    where: { userId, returnedAt: null },
    select: { ...ISSUE_SELECT, asset: { select: { id: true, number: true, name: true, type: true, make: true, model: true, serial: true, entity: { select: { name: true, shortName: true } } } } },
    orderBy: { issuedAt: "asc" },
  });
}

export async function issueHistory(assetId: number) {
  return prisma.assetIssue.findMany({ where: { assetId }, select: ISSUE_SELECT, orderBy: { id: "desc" }, take: 50 });
}
