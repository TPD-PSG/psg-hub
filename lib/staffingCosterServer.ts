// Staffing costers on the server (3 Dec 2026): who can work on one, what the page gets, sending it
// for sign-off (the producer by an emailed link, or someone at PSG), recording the decision, and
// putting each department's signed-off total on the production's Budget as its own line.
import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { sendEmail, mailConfigured } from "@/lib/mail";
import { notify } from "@/lib/clientPortal";
import { costerTotals, pliState, contentKey, parseTemplate, PSG_TEMPLATE, type CosterContent, type CosterTemplate } from "@/lib/staffingCoster";
import { canEditProductions } from "@/lib/permissions";

const ORIGIN = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const newCosterToken = () => crypto.randomBytes(24).toString("base64url");
export const parseContent = (s: string | null | undefined): CosterContent => {
  try { const c = JSON.parse(s ?? "{}"); return { days: c.days ?? [], departments: c.departments ?? [], rows: c.rows ?? [], notes: c.notes ?? null }; }
  catch { return { days: [], departments: [], rows: [], notes: null }; }
};

/** PSG staff who can open the production's Crew tab. */
export async function productionCrewStaff(productionId: number): Promise<{ userId: number; role: string; canSetup: boolean } | { error: NextResponse }> {
  const a = await requireProductionAccess(productionId, "crew");
  if ("error" in a) return a;
  if (a.role !== "admin" && a.role !== "member") return { error: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  const perms = (a.session.user as { permissions?: string | null } | undefined)?.permissions ?? null;
  return { userId: a.userId, role: a.role, canSetup: canEditProductions(a.role, perms) };
}

// ── The standard setup new costers start from (4 Dec 2026) ───────────────────
// Saved from a coster by an admin or staff ticked "Can edit production settings". Until then, PSG's original.
export const SETUP_KEY = "staffing_coster_setup";
export type SavedSetup = { setup: CosterTemplate; savedBy: string | null; savedAt: string | null; from: string | null; original: boolean };
export async function loadSetup(): Promise<SavedSetup> {
  const row = await prisma.setting.findUnique({ where: { key: SETUP_KEY } });
  if (row) {
    try {
      const v = JSON.parse(row.value);
      const setup = parseTemplate(v.setup);
      if (setup) return { setup, savedBy: v.savedBy ?? null, savedAt: v.savedAt ?? null, from: v.from ?? null, original: false };
    } catch { /* fall back to PSG's original */ }
  }
  return { setup: PSG_TEMPLATE, savedBy: null, savedAt: null, from: null, original: true };
}
export async function saveSetup(setup: CosterTemplate, savedBy: string | null, from: string) {
  const value = JSON.stringify({ setup, savedBy, savedAt: new Date().toISOString(), from });
  await prisma.setting.upsert({ where: { key: SETUP_KEY }, create: { key: SETUP_KEY, value }, update: { value } });
}

/** One coster, checked against its production. */
export async function costerFor(id: unknown) {
  const c = await prisma.staffingCoster.findUnique({ where: { id: Number(id) || 0 } });
  if (!c) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const a = await productionCrewStaff(c.productionId);
  if ("error" in a) return a;
  return { coster: c, user: a };
}
type Coster = NonNullable<Awaited<ReturnType<typeof prisma.staffingCoster.findUnique>>>;

/** Crew picked on a coster: names and public liability cover. */
async function crewOf(content: CosterContent) {
  const ids = [...new Set(content.rows.map(r => r.crewId).filter((x): x is number => !!x))];
  const crew = ids.length ? await prisma.crew.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true, insuranceExpiry: true } }) : [];
  return new Map(crew.map(c => [c.id, { id: c.id, name: c.name, email: c.email, pli: pliState(c.insuranceExpiry, content.days), insuranceExpiry: c.insuranceExpiry }]));
}

/** What the coster page gets. */
export async function costerOut(c: Coster, viewer?: { userId: number; role: string; canSetup?: boolean }) {
  const content = parseContent(c.content);
  const crew = await crewOf(content);
  const [production, approver] = await Promise.all([
    prisma.production.findUnique({ where: { id: c.productionId }, select: { id: true, name: true, productionManager: true, logoUrl: true } }),
    c.approverId ? prisma.user.findUnique({ where: { id: c.approverId }, select: { id: true, name: true } }) : null,
  ]);
  let lines: { department: string; id: number; budgeted: number | null; missing: boolean }[] = [];
  if (c.budgetLines) {
    const map = JSON.parse(c.budgetLines) as Record<string, number>;
    const found = await prisma.budgetLine.findMany({ where: { id: { in: Object.values(map) } }, select: { id: true, budgeted: true } });
    lines = Object.entries(map).map(([department, id]) => { const f = found.find(x => x.id === id); return { department, id, budgeted: f?.budgeted ?? null, missing: !f }; });
  }
  return {
    id: c.id, productionId: c.productionId, name: c.name, status: c.status, route: c.route, sentAt: c.sentAt, sentToName: c.sentToName, sentToEmail: c.sentToEmail,
    approver, decidedAt: c.decidedAt, decidedBy: c.decidedBy, decisionNote: c.decisionNote, signedTotal: c.signedTotal, createdAt: c.createdAt, updatedAt: c.updatedAt,
    production: production ? { id: production.id, name: production.name, productionManager: production.productionManager, logoUrl: production.logoUrl } : null,
    content, totals: costerTotals(content), crew: Object.fromEntries(crew), budgetLines: lines,
    link: c.token && c.status === "sent" ? `/coster/${c.token}` : null, // the producer's link, to copy if email isn't set up
    changedSinceSent: !!c.sentContent && contentKey(parseContent(c.sentContent)) !== contentKey(content),
    canSaveSetup: !!viewer?.canSetup,
    canRecordAgreed: !!viewer && (viewer.role === "admin" || !!viewer.canSetup || viewer.userId === c.approverId),
    canDecide: !!viewer && c.status === "sent" && c.route === "psg" && (viewer.userId === c.approverId || viewer.role === "admin"),
  };
}
export type CosterOut = Awaited<ReturnType<typeof costerOut>>;

/** The producer's emailed link (and a Hub notification if their email has a login). */
export async function emailProducer(c: Coster, prodName: string, fromName: string | null) {
  if (!c.sentToEmail || !c.token) return null;
  const link = `${ORIGIN()}/coster/${c.token}`;
  const total = costerTotals(parseContent(c.content)).total;
  const subject = `Staffing costs to sign off: ${prodName} (${c.name})`;
  let emailed: string | null = null;
  if (mailConfigured()) {
    const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px">
      <p>Hi ${esc((c.sentToName ?? "").split(/\s+/)[0] || "there")},</p>
      <p>Here are the staffing costs for <strong>${esc(prodName)}</strong> (${esc(c.name)}), coming to <strong>£${total.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> plus VAT. Please look through them and sign them off, or tell us what to change.</p>
      <p><a href="${link}" style="display:inline-block;background:#0a1941;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">See the staffing costs</a></p>
      <p style="color:#5f626a;font-size:12px">${fromName ? `Sent by ${esc(fromName)}, ` : ""}Production Solutions Group. This link is just for you.</p></div>`;
    try { await sendEmail({ to: c.sentToEmail, subject, html }); emailed = c.sentToEmail; } catch (e) { console.error("[costers] email", e instanceof Error ? e.message : e); }
  }
  const users = await prisma.user.findMany({ where: { email: { equals: c.sentToEmail.trim().toLowerCase() }, deactivatedAt: null }, select: { id: true } });
  if (users.length) await notify(users.map(u => u.id), { title: subject, body: `£${total.toFixed(2)} + VAT`, link: `/coster/${c.token}`, kind: "coster_signoff" });
  return emailed;
}

/**
 * Signed off: each department's total goes onto the production's Budget as its own line (its
 * account code as the nominal code). Signing off again updates the same lines.
 */
export async function pushToBudget(c: Coster) {
  const content = parseContent(c.content);
  const t = costerTotals(content);
  const map: Record<string, number> = c.budgetLines ? JSON.parse(c.budgetLines) : {};
  for (const d of t.departments) {
    if (!d.total && !map[d.name]) continue;
    const existing = map[d.name] ? await prisma.budgetLine.findFirst({ where: { id: map[d.name], productionId: c.productionId } }) : null;
    const data = { department: d.name, description: `Staffing: ${c.name}`, nominalCode: d.code, budgeted: d.total };
    if (existing) await prisma.budgetLine.update({ where: { id: existing.id }, data });
    else map[d.name] = (await prisma.budgetLine.create({ data: { ...data, productionId: c.productionId, notes: "From the staffing coster (signed off)" } })).id;
  }
  // Departments no longer on the coster: their lines go to £0 rather than vanishing (spend may be on them)
  const names = new Set(t.departments.map(d => d.name));
  for (const [name, id] of Object.entries(map)) if (!names.has(name)) await prisma.budgetLine.updateMany({ where: { id, productionId: c.productionId }, data: { budgeted: 0 } });
  return { map, total: t.total };
}

/** Record a decision. Signed off: budget lines updated and the sender told. Changes: the sender told. */
export async function decide(c: Coster, decision: "approve" | "changes", who: string, note: string | null): Promise<boolean> {
  const now = new Date();
  // Claim the decision first, so two at once (a double tap, or the producer and PSG together) can't
  // both put lines on the Budget (round 4 audit). Returns false if someone else got there first.
  const { count } = await prisma.staffingCoster.updateMany({ where: { id: c.id, status: c.status }, data: { status: "deciding" } });
  if (!count) return false;
  if (decision === "approve") {
    const fresh = (await prisma.staffingCoster.findUnique({ where: { id: c.id } })) ?? c;
    const { map, total } = await pushToBudget(fresh);
    await prisma.staffingCoster.update({ where: { id: c.id }, data: { status: "signed_off", decidedAt: now, decidedBy: who, decisionNote: note, token: null, signedTotal: total, budgetLines: JSON.stringify(map) } });
  } else {
    await prisma.staffingCoster.update({ where: { id: c.id }, data: { status: "changes", decidedAt: now, decidedBy: who, decisionNote: note, token: null } });
  }
  const p = await prisma.production.findUnique({ where: { id: c.productionId }, select: { name: true } });
  await notify([c.createdById], {
    title: decision === "approve" ? `${who} signed off the staffing coster for ${p?.name ?? "a production"}` : `${who} asked for changes to the staffing coster for ${p?.name ?? "a production"}`,
    body: `${c.name}${note ? `: ${note}` : ""}`, link: `/productions/${c.productionId}/costers/${c.id}`, kind: "coster_decided",
  });
  return true;
}

/** Edited after it was sent or signed off: back to a draft (the producer's link stops working). */
export async function reopenIfChanged(c: Coster, next: CosterContent, nameChanged: boolean) {
  const was = parseContent(c.content);
  if (c.status === "draft" || (contentKey(was) === contentKey(next) && !nameChanged)) return {};
  return { status: "draft", token: null };
}
