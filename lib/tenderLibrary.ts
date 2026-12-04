// Tenders and bids, stage 2 (4 Dec 2026): the library, server side. Directors and BD (the tenders
// "full" viewers) see and change it all. Policies and certificates are read from the live
// compliance register, never copied.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { complianceStatus } from "@/lib/complianceCore";
import { tenderViewer, type TenderViewer } from "@/lib/tenders";
import { answerStatus, cleanTags, cleanTurnover, isCompanyNumber, isIcoNumber, isTopic, parseTurnover, reviewDue } from "@/lib/tenderLibraryCore";

/** The viewer, if they may use the library (directors and BD). */
export async function libraryViewer(): Promise<TenderViewer | { error: NextResponse }> {
  const v = await tenderViewer();
  if ("error" in v) return v;
  if (!v.full) return { error: NextResponse.json({ error: "The library is for directors and BD" }, { status: 403 }) };
  return v;
}

const PERSON = { select: { id: true, name: true } };

/** Everything the library page shows. */
export async function library(now = new Date()) {
  const [answers, cases, policies, entities, cvs, staff, productions, jobs, deals] = await Promise.all([
    prisma.libraryAnswer.findMany({ where: { archived: false }, include: { owner: PERSON }, orderBy: [{ topic: "asc" }, { title: "asc" }] }),
    prisma.caseStudy.findMany({
      where: { archived: false },
      include: { production: { select: { id: true, name: true } }, job: { select: { id: true, number: true, title: true } }, opportunity: { select: { id: true, title: true } }, photos: { select: { id: true, name: true, kind: true, mime: true }, orderBy: { id: "asc" } } },
      orderBy: [{ startDate: "desc" }, { id: "desc" }],
    }),
    prisma.complianceItem.findMany({
      where: { archived: false },
      select: { id: true, category: true, name: true, issuer: true, cover: true, expiresAt: true, reviewAt: true, version: true, entity: { select: { id: true, name: true, shortName: true } }, _count: { select: { documents: true } } },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    }),
    prisma.entity.findMany({ where: { archived: false }, select: { id: true, name: true, shortName: true, address: true, phone: true, companyProfile: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.bidCv.findMany({ where: { archived: false }, select: { id: true, name: true, role: true, userId: true, user: PERSON, summary: true, experience: true, qualifications: true, reviewedAt: true, fileName: true, updatedAt: true }, orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.production.findMany({ select: { id: true, name: true, startDate: true }, orderBy: [{ startDate: "desc" }, { id: "desc" }], take: 400 }),
    prisma.job.findMany({ select: { id: true, number: true, title: true }, orderBy: { id: "desc" }, take: 400 }),
    // Won BD deals, to start a case study from (brief: "pull from BD")
    prisma.opportunity.findMany({
      where: { stage: "won" },
      select: {
        id: true, title: true, type: true, value: true, closeDate: true, description: true,
        client: { select: { name: true, type: true } },
        production: { select: { id: true, name: true, venue: true, startDate: true, endDate: true, venueRef: { select: { name: true } } } },
        job: { select: { id: true, number: true, title: true, startDate: true, endDate: true } },
        caseStudies: { select: { id: true } },
      },
      orderBy: [{ closeDate: "desc" }, { id: "desc" }], take: 200,
    }),
  ]);
  return {
    answers: answers.map(a => ({ ...a, status: answerStatus(a, now), reviewDue: reviewDue(a) })),
    cases,
    policies: policies.map(p => ({ ...p, documents: p._count.documents, _count: undefined, status: complianceStatus(p, now) })),
    // A company without a profile yet starts from what the Hub already has (its name, address, phone)
    profiles: entities.map(e => ({
      entityId: e.id, entityName: e.name, shortName: e.shortName,
      profile: e.companyProfile
        ? { ...e.companyProfile, turnover: parseTurnover(e.companyProfile.turnover) }
        : { legalName: e.name, registeredAddress: e.address, phone: e.phone, turnover: [] as { year: number; amount: number }[] },
      saved: !!e.companyProfile,
    })),
    cvs, staff, productions, jobs,
    deals: deals.map(d => ({
      id: d.id, title: d.title, type: d.type, closeDate: d.closeDate, client: d.client?.name ?? null, clientType: d.client?.type ?? null,
      venue: d.production?.venueRef?.name ?? d.production?.venue ?? null,
      startDate: d.production?.startDate ?? d.job?.startDate ?? null, endDate: d.production?.endDate ?? d.job?.endDate ?? null,
      productionId: d.production?.id ?? null, jobId: d.job?.id ?? null, summary: d.description, used: d.caseStudies.length > 0,
    })),
  };
}
export type LibraryData = Awaited<ReturnType<typeof library>>;

// ── Fields from forms ─────────────────────────────────────────────────────────

const text = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) || null : null);
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null);
const intOrNull = (v: unknown) => (v === "" || v == null ? null : Number.isInteger(Number(v)) && Number(v) >= 0 ? Number(v) : NaN);
type Fields = { data: Record<string, unknown> } | { error: string };

async function staffId(v: unknown, label: string): Promise<number | null | { error: string }> {
  if (v === "" || v == null) return null;
  const id = Number(v);
  if (!Number.isInteger(id) || !(await prisma.user.count({ where: { id, role: { in: ["admin", "member"] } } }))) return { error: `${label} must be a member of staff` };
  return id;
}

export async function answerFields(b: Record<string, unknown>, creating: boolean): Promise<Fields> {
  const has = (k: string) => creating || k in b;
  const data: Record<string, unknown> = {};
  if (has("title")) { const t = text(b.title, 160); if (!t) return { error: "Give the answer a title" }; data.title = t; }
  if (has("topic")) { if (!isTopic(b.topic)) return { error: "Pick a topic" }; data.topic = b.topic; }
  if (has("text")) data.text = typeof b.text === "string" ? b.text.slice(0, 30000) : "";
  if (has("ownerId")) { const o = await staffId(b.ownerId, "The owner"); if (o && typeof o === "object") return o; data.ownerId = o; }
  if ("reviewMonths" in b) {
    const m = Number(b.reviewMonths);
    if (!Number.isInteger(m) || m < 1 || m > 36) return { error: "Review every 1 to 36 months" };
    data.reviewMonths = m;
  }
  // Saving a new answer, or ticking "reviewed", counts as a review today
  if (creating || b.reviewed === true) data.reviewedAt = new Date();
  if ("archived" in b) data.archived = !!b.archived;
  return { data };
}

export async function caseFields(b: Record<string, unknown>, creating: boolean): Promise<Fields> {
  const has = (k: string) => creating || k in b;
  const data: Record<string, unknown> = {};
  if (has("title")) { const t = text(b.title, 160); if (!t) return { error: "Give the case study a title" }; data.title = t; }
  for (const k of ["client", "venue"] as const) if (has(k)) data[k] = text(b[k], 160);
  for (const k of ["whatWeDid", "results"] as const) if (has(k)) data[k] = text(b[k], 8000);
  for (const k of ["startDate", "endDate"] as const) if (has(k)) data[k] = day(b[k]);
  if (data.startDate && data.endDate && (data.endDate as Date) < (data.startDate as Date)) return { error: "The end date is before the start" };
  if (has("audience")) { const n = intOrNull(b.audience); if (Number.isNaN(n)) return { error: "Audience is a whole number" }; data.audience = n; }
  if (has("sectors")) data.sectors = cleanTags(b.sectors);
  if (has("productionId")) {
    const id = intOrNull(b.productionId);
    if (id !== null && (Number.isNaN(id) || !(await prisma.production.count({ where: { id } })))) return { error: "Unknown production" };
    data.productionId = id;
  }
  if (has("jobId")) {
    const id = intOrNull(b.jobId);
    if (id !== null && (Number.isNaN(id) || !(await prisma.job.count({ where: { id } })))) return { error: "Unknown job" };
    data.jobId = id;
  }
  if (has("opportunityId")) {
    const id = intOrNull(b.opportunityId);
    if (id !== null && (Number.isNaN(id) || !(await prisma.opportunity.count({ where: { id } })))) return { error: "Unknown BD deal" };
    data.opportunityId = id;
  }
  if (has("okToName")) data.okToName = b.okToName === true;
  if ("archived" in b) data.archived = !!b.archived;
  return { data };
}

export async function cvFields(b: Record<string, unknown>, creating: boolean): Promise<Fields> {
  const has = (k: string) => creating || k in b;
  const data: Record<string, unknown> = {};
  if (has("userId")) { const u = await staffId(b.userId, "The person"); if (u && typeof u === "object") return u; data.userId = u; }
  if (has("name")) {
    let n = text(b.name, 120);
    // Picking a member of staff fills their name
    if (!n && typeof data.userId === "number") n = (await prisma.user.findUnique({ where: { id: data.userId }, select: { name: true } }))?.name ?? null;
    if (!n) return { error: "Whose CV is it?" };
    data.name = n;
  }
  if (has("role")) data.role = text(b.role, 120);
  for (const k of ["summary", "experience", "qualifications"] as const) if (has(k)) data[k] = text(b[k], 8000);
  if (creating || b.reviewed === true) data.reviewedAt = new Date();
  if ("archived" in b) data.archived = !!b.archived;
  return { data };
}

export function profileFields(b: Record<string, unknown>): Fields {
  const data: Record<string, unknown> = {};
  for (const k of ["legalName", "registeredAddress", "tradingAddress", "about"] as const) if (k in b) data[k] = text(b[k], k === "about" ? 4000 : 300);
  for (const k of ["website", "email", "phone", "vatNumber"] as const) if (k in b) data[k] = text(b[k], 160);
  if ("companyNumber" in b) {
    const c = text(b.companyNumber, 20)?.toUpperCase().replace(/\s+/g, "") ?? null;
    if (c && !isCompanyNumber(c)) return { error: "A company number is 8 characters, e.g. 09876543 or SC123456" };
    data.companyNumber = c;
  }
  if ("icoNumber" in b) {
    const c = text(b.icoNumber, 20)?.toUpperCase().replace(/\s+/g, "") ?? null;
    if (c && !isIcoNumber(c)) return { error: "An ICO registration number looks like ZA123456" };
    data.icoNumber = c;
  }
  if ("cdpId" in b) data.cdpId = text(b.cdpId, 40);
  if ("website" in b && data.website && !/^https?:\/\//i.test(data.website as string)) data.website = `https://${data.website}`;
  if ("email" in b && data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email as string)) return { error: "That email doesn't look right" };
  for (const k of ["founded", "employees"] as const) if (k in b) {
    const n = intOrNull(b[k]);
    if (Number.isNaN(n) || (k === "founded" && n !== null && (n < 1800 || n > 2100))) return { error: k === "founded" ? "Founded is a year, e.g. 2015" : "Employees is a whole number" };
    data[k] = n;
  }
  if ("turnover" in b) { const t = cleanTurnover(b.turnover); if ("error" in t) return t; data.turnover = JSON.stringify(t); }
  return { data };
}

// ── Files ─────────────────────────────────────────────────────────────────────

const PHOTO = ["image/jpeg", "image/png", "image/webp"];
const DOC = ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/msword"];

/** Add a photo, or a document (a client's letter, a plan, a report: PDF or Word), to a case study.
 *  Its files carry the case study's sector tags, so they're found by sector with it. */
export async function addCasePhoto(caseStudyId: number, file: File) {
  const kind = PHOTO.includes(file.type) ? "photo" : DOC.includes(file.type) ? "document" : null;
  if (!kind) return { error: "Upload a picture (JPEG, PNG or WebP) or a document (PDF or Word)" };
  if (file.size > 15 * 1024 * 1024) return { error: "That file is too big (15 MB at most)" };
  if ((await prisma.caseStudyPhoto.count({ where: { caseStudyId, kind } })) >= 12) return { error: `12 ${kind}s at most per case study` };
  const saved = await saveFile("tender-library", file.name, Buffer.from(await file.arrayBuffer()), file.type);
  await prisma.caseStudyPhoto.create({ data: { caseStudyId, kind, name: file.name.slice(0, 160), mime: file.type, fileKey: saved.key, data: saved.base64 ?? "" } });
  return { ok: true };
}

/** Set (or replace) a CV's file; returns the old key to remove. */
export async function setCvFile(cvId: number, file: File) {
  if (!DOC.includes(file.type)) return { error: "Upload a PDF or Word document" };
  if (file.size > 15 * 1024 * 1024) return { error: "That file is too big (15 MB at most)" };
  const saved = await saveFile("tender-library", file.name, Buffer.from(await file.arrayBuffer()), file.type);
  const old = await prisma.bidCv.findUnique({ where: { id: cvId }, select: { fileKey: true } });
  await prisma.bidCv.update({ where: { id: cvId }, data: { fileName: file.name.slice(0, 160), fileMime: file.type, fileKey: saved.key, fileData: saved.base64, reviewedAt: new Date() } });
  return { ok: true, oldKey: old?.fileKey ?? null };
}
