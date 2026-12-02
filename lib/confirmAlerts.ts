// "Build confirmed" emails (2 Dec 2026). Each workshop space keeps a list of Hub users (chosen by an
// admin on its Build jobs page) who are emailed, and notified in the Hub, when one of its builds is
// confirmed: its Confirmation stage marked complete, or the build moved past it. Once per build.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { wantsEmail } from "@/lib/notifyPrefs";
import { sendEmail, mailConfigured } from "@/lib/mail";

export const parseIds = (raw: string | null | undefined): number[] => {
  try { const v = JSON.parse(raw ?? "[]"); return Array.isArray(v) ? [...new Set(v.map(Number).filter(n => Number.isInteger(n) && n > 0))] : []; } catch { return []; }
};

/** Who a workshop emails when a build is confirmed (active users only). */
export async function alertPeople(entityId: number) {
  const e = await prisma.entity.findUnique({ where: { id: entityId }, select: { confirmAlertUserIds: true } });
  const ids = parseIds(e?.confirmAlertUserIds);
  if (!ids.length) return [];
  const users = await prisma.user.findMany({ where: { id: { in: ids }, deactivatedAt: null }, select: { id: true, name: true, email: true } });
  return ids.map(id => users.find(u => u.id === id)).filter((u): u is NonNullable<typeof u> => !!u);
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** If the build's Confirmation is complete and nobody's been told yet, tell the workshop's list. */
export async function confirmAlertIfDue(jobId: number, byUserId: number | null) {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: { id: true, number: true, title: true, jobType: true, confirmAlerted: true, entityId: true, endDate: true, client: { select: { name: true } }, forProduction: { select: { name: true } }, entity: { select: { name: true, slug: true, hasSpace: true } } },
  });
  if (!job || job.confirmAlerted || !job.entityId || job.jobType !== "workshop") return false;
  const confirmed = await prisma.jobStage.count({ where: { jobId, stage: "confirmation", status: "done" } });
  if (!confirmed) return false;
  // Claim it first, so two changes at once can't both send
  const claimed = await prisma.job.updateMany({ where: { id: jobId, confirmAlerted: false }, data: { confirmAlerted: true } });
  if (!claimed.count) return false;
  const people = await alertPeople(job.entityId);
  if (!people.length) return true;
  const by = byUserId ? (await prisma.user.findUnique({ where: { id: byUserId }, select: { name: true } }))?.name ?? null : null;
  const path = job.entity?.hasSpace && job.entity.slug ? `/spaces/${job.entity.slug}/jobs/${job.id}` : `/jobs/${job.id}`;
  const facts = [job.client?.name ? `Client: ${job.client.name}` : null, job.forProduction?.name ? `Show: ${job.forProduction.name}` : null, job.endDate ? `Due out: ${job.endDate.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : null, by ? `Confirmed by ${by}` : null].filter((x): x is string => !!x);
  await notify(people.map(p => p.id), { title: `Build confirmed: ${job.title}`, body: [job.number, ...facts].join(" · "), link: path, kind: "build_confirmed" });
  if (!mailConfigured()) return true;
  const wants = await wantsEmail(people.map(p => p.id), "build_confirmed"); // their notification settings
  const origin = process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
  for (const p of people.filter(p => wants.has(p.id))) {
    try {
      await sendEmail({
        to: p.email,
        subject: `Build confirmed: ${job.title} (${job.number})`,
        html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px"><p>Hi ${esc((p.name || "there").split(/\s+/)[0])},</p><p><strong>${esc(job.title)}</strong> (${esc(job.number)}) has been confirmed${job.entity ? ` at ${esc(job.entity.name)}` : ""}.</p>${facts.length ? `<p>${facts.map(esc).join("<br>")}</p>` : ""}<p><a href="${origin}${path}" style="display:inline-block;background:#1a1d21;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">Open the build</a></p><p style="color:#5f626a;font-size:12px">You get this because you're on the list for build confirmations on the Build jobs page.</p></div>`,
      });
    } catch (e) { console.error("[confirm-alert] email", e instanceof Error ? e.message : e); }
  }
  return true;
}
