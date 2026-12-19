// Recruitment stage 2 (build plan, 10 Dec 2026): the public side. The two websites read the jobs feed
// (published, approved, open jobs not past their closing date) and post applications here with the CV
// and photos of work. Each applicant gets a thank-you email from the recruitment address; the hiring
// manager is told in the Hub. When a published job changes, the websites are asked to refresh.
import { prisma } from "@/lib/prisma";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { notify } from "@/lib/clientPortal";
import { saveFile } from "@/lib/storage";
import { applicantEmailHtml, brandFor, hubOrigin } from "@/lib/recruitmentEmailCore";
import { checkApplication, checkFiles, isVia, onCareersPages, parseApplyForm, sourceLabel, type IncomingFile } from "@/lib/recruitmentCore";

export const REC_FROM = () => process.env.REC_FROM_EMAIL || "recruitment@production-solutions.group";

// The websites allowed to post applications from a browser (and localhost while developing)
const ORIGINS = ["https://production-solutions.group", "https://www.production-solutions.group", "https://www.workshop-stoke.co.uk", "https://workshop-stoke.co.uk"];
export function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const extra = (process.env.CAREERS_ORIGINS ?? "").split(",").map(s => s.trim()).filter(Boolean);
  if ([...ORIGINS, ...extra].includes(origin)) return origin;
  if (process.env.NODE_ENV !== "production" && /^http:\/\/localhost:\d+$/.test(origin)) return origin;
  return null;
}

type FeedJob = Awaited<ReturnType<typeof feedRows>>[number];
const feedRows = () => prisma.recJob.findMany({
  where: { status: "open", approval: "approved", visibility: "published" },
  orderBy: [{ postedAt: "desc" }, { id: "desc" }],
  select: { slug: true, title: true, team: true, location: true, employmentType: true, salary: true, hours: true, closingDate: true, advert: true, postedAt: true, applyForm: true, status: true, approval: true, visibility: true, company: { select: { code: true, name: true } } },
});

const publicJob = (j: FeedJob) => ({
  slug: j.slug, title: j.title, company: { code: j.company.code, name: j.company.name }, team: j.team, location: j.location, employmentType: j.employmentType,
  salary: j.salary, hours: j.hours, closingDate: j.closingDate ? j.closingDate.toISOString().slice(0, 10) : null, postedAt: j.postedAt?.toISOString() ?? null,
  advert: j.advert ?? "", applyForm: parseApplyForm(j.applyForm, j.company.code),
});
export type CareersJob = ReturnType<typeof publicJob>;

/** A job in any state for its private preview link (19 Dec 2026), or null for a bad link. */
export async function previewJob(id: number): Promise<(CareersJob & { preview: { status: string; approval: string; visibility: string } }) | null> {
  const j = await prisma.recJob.findUnique({ where: { id }, select: { slug: true, title: true, team: true, location: true, employmentType: true, salary: true, hours: true, closingDate: true, advert: true, postedAt: true, applyForm: true, status: true, approval: true, visibility: true, company: { select: { code: true, name: true } } } });
  return j ? { ...publicJob(j), preview: { status: j.status, approval: j.approval, visibility: j.visibility } } : null;
}

/** The jobs on the careers pages. The TWS site shows TWS jobs only; the PSG site shows both companies'. */
export async function careersFeed(site: string | null): Promise<CareersJob[]> {
  const now = new Date();
  return (await feedRows()).filter(j => onCareersPages(j, now) && (site !== "tws" || j.company.code === "TWS")).map(publicJob);
}

export async function careersJob(slug: string): Promise<CareersJob | null> {
  return (await careersFeed(null)).find(j => j.slug === slug) ?? null;
}

const SITE_SOURCE: Record<string, string> = { psg: "psg_site", tws: "tws_site" };

export type ApplyFile = IncomingFile & { buffer: Buffer };

/** Take an application. Returns { ok }, { declined: message } (no right to work: nothing kept) or { error }. */
export async function applyToJob(slug: string, fields: Record<string, unknown>, files: ApplyFile[]) {
  const job = await prisma.recJob.findUnique({ where: { slug }, include: { company: true } });
  if (!job || !onCareersPages(job)) return { error: "This job is no longer taking applications", status: 410 as const };
  const form = parseApplyForm(job.applyForm, job.company.code);
  const checked = checkApplication(form, { ...fields, hasWorkFiles: files.some(f => f.kind === "work") });
  if ("declined" in checked) return { declined: checked.declined };
  if ("error" in checked) return { error: checked.error, field: checked.field, status: 400 as const };
  const fileError = checkFiles(form, files);
  if (fileError) return { error: fileError, field: "files", status: 400 as const };
  const a = checked.ok;
  const saved = [];
  for (const f of files) {
    const { key, base64 } = await saveFile("recruitment", f.name, f.buffer, f.type);
    saved.push({ kind: f.kind, name: f.name.slice(0, 200), mime: f.type, size: f.size, fileKey: key, fileData: base64 });
  }
  // Stage 6: came from a job board? The websites pass on ?via=indeed|linkedin|referral from the job link
  const source = isVia(fields.via) ? fields.via : SITE_SOURCE[String(fields.site ?? "")] ?? "hub";
  const applicant = await prisma.recApplicant.create({
    data: {
      jobId: job.id, name: a.name, email: a.email, phone: a.phone, address: a.address, portfolio: a.portfolio, rightToWork: true,
      answers: a.answers.length ? JSON.stringify(a.answers) : null, consent: a.consent, source,
      // Talent pool: kept 12 months from today unless they agree again (stage 6 deletes on the rules)
      deleteAfter: a.consent === "any" ? new Date(Date.now() + 365 * 86400e3) : null,
      files: { create: saved },
      events: { create: { kind: "applied", toStage: "new", text: `Applied through the ${source === "tws_site" ? "TWS" : source === "psg_site" ? "Production Solutions Group" : isVia(source) ? `website from ${sourceLabel(source)}: the` : "Hub"} careers page` } },
    },
    select: { id: true },
  });
  await notify(job.hiringManagerId ? [job.hiringManagerId] : [], { kind: "rec_applicant", title: `New applicant for ${job.title}: ${a.name}`, body: null, link: `/recruitment/jobs/${job.id}` }).catch(() => null);
  await thankYou(a.email, a.name, job.title, job.company.name).catch(err => console.error("[recruitment] thank-you email failed", err?.message ?? err));
  return { ok: true as const, id: applicant.id };
}


/** The thank-you email on applying (as Sage sent), from the recruitment address. Never to .test addresses. */
export async function thankYou(to: string, name: string, title: string, company: string) {
  if (!mailConfigured() || /\.test$/i.test(to)) return false;
  const first = name.split(/\s+/)[0];
  const subject = `Thank you for applying: ${title}`;
  await sendEmail({
    to, from: REC_FROM(), fromName: company, subject,
    html: applicantEmailHtml({ brand: brandFor(company), company, origin: hubOrigin(), title: subject, body: `Hello ${first},\n\nThank you for applying for the ${title} job at ${company}. We've got your application and we'll be in touch once we've looked at it.\n\nIf you have any questions, reply to this email.\n\nBest wishes,\n${company}` }),
  });
  return true;
}

/** Ask the websites to refresh their jobs (CAREERS_REVALIDATE_URLS, comma separated; same secret for each). */
export function pingCareersSites() {
  const urls = (process.env.CAREERS_REVALIDATE_URLS ?? "").split(",").map(s => s.trim()).filter(Boolean);
  const secret = process.env.CAREERS_REVALIDATE_SECRET;
  if (!urls.length || !secret) return;
  for (const url of urls) {
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` }, body: "{}", signal: AbortSignal.timeout(5000) })
      .catch(err => console.error("[recruitment] careers refresh failed", url, err?.message ?? err));
  }
}
