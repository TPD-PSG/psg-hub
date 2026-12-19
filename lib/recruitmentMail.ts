// Recruitment (stages 3–4, 10 Dec 2026): emails to applicants from the recruitment address, and what
// happens when someone reaches a stage (the stage's cog): email them from a template (the practical
// task stage adds the job's task brief), tell the hiring team, and ask the team for scorecards.
import { prisma } from "@/lib/prisma";
import { mailConfigured, sendEmail, type MailAttachment } from "@/lib/mail";
import { notify } from "@/lib/clientPortal";
import { fillTemplate, parseIds, parseStageActions, stageLabel } from "@/lib/recruitmentCore";
import { REC_FROM } from "@/lib/recruitmentCareers";
import { applicantEmailHtml, brandFor, hubOrigin } from "@/lib/recruitmentEmailCore";

export type Sent = "sent" | "not_sent";

/** One email to an applicant. Never to .test addresses, nor when email isn't set up. */
export async function sendToApplicant(to: string, fromName: string, subject: string, body: string, attachments?: MailAttachment[]): Promise<Sent> {
  if (!mailConfigured() || /\.test$/i.test(to)) return "not_sent";
  try {
    await sendEmail({ keep: attachments?.length ? { kind: "recruitment" } : undefined, to, from: REC_FROM(), fromName, subject, html: applicantEmailHtml({ brand: brandFor(fromName), company: fromName, origin: hubOrigin(), title: subject, body }), attachments });
    return "sent";
  } catch (e) {
    console.error("[recruitment] email failed", (e as Error)?.message ?? e);
    return "not_sent";
  }
}

/** The hiring team: the hiring manager and the job's team, without the person acting. */
export function hiringTeam(job: { hiringManagerId: number | null; teamIds: string | null }, except?: number) {
  return [...new Set([job.hiringManagerId, ...parseIds(job.teamIds)].filter((x): x is number => typeof x === "number" && x !== except))];
}

/** Run a stage's actions for people who have just reached it. */
export async function runStageActions(jobId: number, applicantIds: number[], stage: string, byUserId: number) {
  if (!applicantIds.length) return;
  const job = await prisma.recJob.findUnique({ where: { id: jobId }, select: { id: true, title: true, hiringManagerId: true, teamIds: true, stageActions: true, taskBrief: true, company: { select: { id: true, name: true } } } });
  if (!job) return;
  const action = parseStageActions(job.stageActions)[stage as keyof ReturnType<typeof parseStageActions>];
  if (!action) return;
  const people = await prisma.recApplicant.findMany({ where: { id: { in: applicantIds }, jobId }, select: { id: true, name: true, email: true } });
  const tpl = action.emailTemplateId ? await prisma.recEmailTemplate.findFirst({ where: { id: action.emailTemplateId, OR: [{ companyId: null }, { companyId: job.company.id }] } }) : null;
  for (const p of people) {
    if (tpl) {
      const v = { name: p.name, jobTitle: job.title, company: job.company.name };
      const brief = stage === "task" && job.taskBrief?.trim() ? `\n\nThe task\n\n${job.taskBrief.trim()}` : "";
      const subject = fillTemplate(tpl.subject, v);
      const r = await sendToApplicant(p.email, job.company.name, subject, fillTemplate(tpl.body, v) + brief);
      await prisma.recApplicantEvent.create({ data: { applicantId: p.id, userId: byUserId, kind: "emailed", text: `${r === "sent" ? "Emailed" : "Email not sent (email isn't set up for this address)"} on reaching ${stageLabel(stage)}: ${subject}${brief ? " (with the task brief)" : ""}` } });
    }
  }
  const team = hiringTeam(job, byUserId);
  if (team.length && (action.emailTeam || action.scorecard)) {
    const who = people.length === 1 ? people[0].name : `${people.length} applicants`;
    for (const p of people.length === 1 ? people : [null]) {
      await notify(team, {
        kind: "rec_team",
        title: action.scorecard ? `${who} reached ${stageLabel(stage)} for ${job.title}: please add your scorecard` : `${who} reached ${stageLabel(stage)} for ${job.title}`,
        body: null,
        link: p ? `/recruitment/applicants/${p.id}` : `/recruitment/jobs/${job.id}/board`,
      }).catch(() => null);
    }
  }
}
