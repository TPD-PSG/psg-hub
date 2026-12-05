// Tenders and bids, stage 3 (4 Dec 2026): a bid's buyer documents and questions, server side.
// Everyone who can see the tender (directors and BD, its lead and its bid team) uploads documents
// and writes answers. Approving an answer (Ready), deleting a question or a document is for
// directors and BD and the bid lead.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile, loadFile } from "@/lib/storage";
import { tenderViewer, visibleTenders, type TenderViewer } from "@/lib/tenders";
import { deliver } from "@/lib/notifyPrefs";
import { answerStatus, parseTurnover } from "@/lib/tenderLibraryCore";
import { caseStudyText, compareNumbers, isDocKind, statusAfterSave } from "@/lib/bidCore";
import { ukTimeOn } from "@/lib/dateRules";

export type Bid = { v: TenderViewer; tender: { id: number; title: string; buyer: string | null; summary: string | null; venue: string | null; leadId: number | null; closesAt: Date | null }; canApprove: boolean };

/** The viewer and the tender, if they can see it. */
export async function bidFor(idRaw: string): Promise<Bid | { error: NextResponse }> {
  const v = await tenderViewer();
  if ("error" in v) return v;
  const id = Number(idRaw);
  const tender = Number.isInteger(id) && id > 0
    ? await prisma.tender.findFirst({ where: { id, ...visibleTenders(v) }, select: { id: true, title: true, buyer: true, summary: true, venue: true, leadId: true, closesAt: true } })
    : null;
  if (!tender) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { v, tender, canApprove: v.full || tender.leadId === v.userId };
}

/** One question on this bid, or the error to send. */
export async function questionFor(b: Bid, qRaw: string) {
  const id = Number(qRaw);
  const q = Number.isInteger(id) ? await prisma.bidQuestion.findFirst({ where: { id, tenderId: b.tender.id } }) : null;
  if (!q) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { q };
}

const PERSON = { select: { id: true, name: true } };
const ids = (s: string | null | undefined): number[] => { try { const v = JSON.parse(s ?? "[]"); return Array.isArray(v) ? v.filter(Number.isInteger) : []; } catch { return []; } };

/** Everything the bid's Documents and Questions pages show. */
export async function bidData(b: Bid, now = new Date()) {
  const tenderId = b.tender.id;
  const [documents, questions, answers, cases, staff, entities] = await Promise.all([
    prisma.buyerDocument.findMany({ where: { tenderId }, select: { id: true, name: true, mime: true, size: true, kind: true, version: true, receivedAt: true, readAt: true, uploadedBy: PERSON }, orderBy: [{ receivedAt: "desc" }, { id: "desc" }] }),
    prisma.bidQuestion.findMany({ where: { tenderId }, include: { owner: PERSON, reviewer: PERSON, approvedBy: PERSON, _count: { select: { versions: true } } } }),
    prisma.libraryAnswer.findMany({ where: { archived: false }, select: { id: true, title: true, topic: true, text: true, timesUsed: true, reviewedAt: true, reviewMonths: true } }),
    prisma.caseStudy.findMany({ where: { archived: false }, select: { id: true, title: true, client: true, venue: true, startDate: true, audience: true, sectors: true, whatWeDid: true, results: true, okToName: true } }),
    prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.entity.count({ where: { archived: false } }),
  ]);
  questions.sort((x, y) => x.sortOrder - y.sortOrder || compareNumbers(x.number, y.number));
  return {
    documents,
    questions: questions.map(q => ({ ...q, versions: q._count.versions, _count: undefined, libraryUsed: ids(q.libraryUsed), casesUsed: ids(q.casesUsed), check: parseCheck(q.check) })),
    library: answers.map(a => ({ id: a.id, title: a.title, topic: a.topic, text: a.text, timesUsed: a.timesUsed, reviewedAt: a.reviewedAt, status: answerStatus(a, now) })),
    // A case study's client stays hidden until they've said OK; the insert text follows the same rule
    cases: cases.map(c => ({ id: c.id, title: c.okToName ? c.title : `${c.title} (not cleared to name)`, okToName: c.okToName, audience: c.audience, venue: c.venue, sectors: c.sectors, text: caseStudyText(c) })),
    staff, hasCompanies: entities > 0,
    canApprove: b.canApprove, full: b.v.full, me: b.v.userId,
    reading: readStatus(tenderId),
  };
}

export function parseCheck(s: string | null): { at: string; gaps: string[]; placeholders: number } | null {
  try { const v = JSON.parse(s ?? "null"); return v && Array.isArray(v.gaps) ? v : null; } catch { return null; }
}

// ── Documents ─────────────────────────────────────────────────────────────────

const DOC_TYPES = [
  "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/plain", "application/zip",
];
export async function addBuyerDocument(tenderId: number, file: File, kind: unknown, version: unknown, by: number) {
  if (!DOC_TYPES.includes(file.type)) return { error: "Upload a PDF, Word, Excel or text file" };
  if (file.size > 40 * 1024 * 1024) return { error: "That file is too big (40 MB at most)" };
  const saved = await saveFile("tender-docs", file.name, Buffer.from(await file.arrayBuffer()), file.type);
  const doc = await prisma.buyerDocument.create({
    data: {
      tenderId, name: file.name.slice(0, 200), mime: file.type, size: file.size, fileKey: saved.key, data: saved.base64 ?? "",
      kind: isDocKind(kind) ? kind : guessKind(file.name), version: typeof version === "string" ? version.trim().slice(0, 40) || null : null, uploadedById: by,
    },
  });
  return { id: doc.id };
}
/** A first guess at a document's kind from its name. */
export function guessKind(name: string): string {
  const n = name.toLowerCase();
  if (/pric|cost|rate/.test(n)) return "pricing";
  if (/spec|requirement|scope/.test(n)) return "spec";
  if (/contract|terms|t&c|conditions/.test(n)) return "contract";
  if (/sq\b|questionnaire|form|declaration|appendix/.test(n)) return "form";
  if (/clarif/.test(n)) return "clarification";
  return /itt|invitation|instructions/.test(n) ? "itt" : "other";
}

// ── Reading the documents with AI (in the background: a long ITT takes a while) ─

// Long AI jobs run in the background, one per key, with the result kept in a Setting row
// (Railway cuts a request off at 60 s; a long ITT or old bid takes longer).
const jobs = new Map<string, Promise<void>>();
export const jobRunning = (key: string) => jobs.has(key);
export async function jobResult(key: string) {
  const row = await prisma.setting.findUnique({ where: { key } });
  try { return row ? JSON.parse(row.value) : null; } catch { return null; }
}
export async function saveJobResult(key: string, value: unknown) {
  const v = JSON.stringify(value);
  await prisma.setting.upsert({ where: { key }, create: { key, value: v }, update: { value: v } });
}
/** Start a job unless one is already going under this key. */
export function startJob(key: string, job: () => Promise<void>) {
  if (jobs.has(key)) return false;
  jobs.set(key, job().finally(() => jobs.delete(key)));
  return true;
}
export const readKey = (tenderId: number) => `bidRead:${tenderId}`;
export const importKey = (userId: number) => `bidImport:${userId}`;
export const readStatus = (tenderId: number) => jobRunning(readKey(tenderId));

/** A buyer document's bytes. */
export async function docBytes(d: { fileKey: string | null; data: string }) {
  return loadFile(d.fileKey, d.data);
}

// ── Saving an answer ──────────────────────────────────────────────────────────

/** Save new answer text as a version; works out the status and counts library use. */
export async function saveAnswer(q: { id: number; status: string; answer: string; libraryUsed: string | null; casesUsed: string | null }, text: string, source: "edit" | "library" | "ai", by: number, used: { library?: number[]; cases?: number[] } = {}) {
  const status = statusAfterSave(q.status, text, source);
  const libBefore = ids(q.libraryUsed), casesBefore = ids(q.casesUsed);
  const newLib = (used.library ?? []).filter(id => !libBefore.includes(id));
  const validLib = newLib.length ? (await prisma.libraryAnswer.findMany({ where: { id: { in: newLib } }, select: { id: true } })).map(x => x.id) : [];
  const newCases = (used.cases ?? []).filter(id => !casesBefore.includes(id));
  const validCases = newCases.length ? (await prisma.caseStudy.findMany({ where: { id: { in: newCases } }, select: { id: true } })).map(x => x.id) : [];
  const changed = text !== q.answer;
  await prisma.$transaction([
    prisma.bidQuestion.update({
      where: { id: q.id },
      data: {
        answer: text, status,
        ...(changed && q.status === "ready" ? { approvedById: null, approvedAt: null } : {}),
        ...(validLib.length ? { libraryUsed: JSON.stringify([...libBefore, ...validLib]) } : {}),
        ...(validCases.length ? { casesUsed: JSON.stringify([...casesBefore, ...validCases]) } : {}),
      },
    }),
    // A library answer counts as used once per question it goes into
    ...(validLib.length ? [prisma.libraryAnswer.updateMany({ where: { id: { in: validLib } }, data: { timesUsed: { increment: 1 } } })] : []),
    ...(changed ? [prisma.bidAnswerVersion.create({ data: { questionId: q.id, text, savedById: by, note: source === "ai" ? "AI draft" : source === "library" ? "From the library" : "Edited" } })] : []),
  ]);
  return status;
}

/** The company facts an answer may use (the first company's profile, as plain lines). */
/** The bidding company's facts: the company chosen for this bid (as Forms and the Proposal use), else the
 *  first company with a profile (round 4 audit: TWS bids were given PSG's facts). */
export async function profileFacts(tenderId?: number): Promise<string | null> {
  const bid = tenderId ? await prisma.tender.findUnique({ where: { id: tenderId }, select: { bidEntityId: true } }) : null;
  const p = (bid?.bidEntityId ? await prisma.companyProfile.findFirst({ where: { entityId: bid.bidEntityId }, include: { entity: { select: { name: true } } } }) : null)
    ?? await prisma.companyProfile.findFirst({ where: { entity: { archived: false } }, orderBy: { entity: { sortOrder: "asc" } }, include: { entity: { select: { name: true } } } });
  if (!p) return null;
  const t = parseTurnover(p.turnover)[0];
  return [
    `Name: ${p.legalName ?? p.entity.name}`, p.founded ? `Founded: ${p.founded}` : null, p.employees ? `Employees: ${p.employees}` : null,
    t ? `Turnover ${t.year}: £${t.amount.toLocaleString("en-GB")}` : null, p.about ? `About us: ${p.about}` : null,
  ].filter(Boolean).join("\n");
}

export async function notifyBid(userIds: (number | null | undefined)[], title: string, body: string, link: string, except: number) {
  const to = [...new Set(userIds.filter((u): u is number => !!u && u !== except))];
  if (to.length) await deliver(to.map(userId => ({ userId, title, body, link, kind: "bid_review" as const })));
}

// ── Question fields from a form ───────────────────────────────────────────────

const text = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) || null : null);
const posInt = (v: unknown, max: number) => (v === "" || v == null ? null : Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) <= max ? Number(v) : NaN);

export async function questionFields(b: Record<string, unknown>, creating: boolean): Promise<{ data: Record<string, unknown> } | { error: string }> {
  const has = (k: string) => creating || k in b;
  const data: Record<string, unknown> = {};
  if (has("wording")) { const w = typeof b.wording === "string" ? b.wording.trim().slice(0, 4000) : ""; if (!w) return { error: "Give the question's wording" }; data.wording = w; }
  if (has("number")) data.number = text(typeof b.number === "number" ? String(b.number) : b.number, 20) ?? "";
  if (has("weighting")) {
    const w = b.weighting === "" || b.weighting == null ? null : Number(b.weighting);
    if (w !== null && !(Number.isFinite(w) && w >= 0 && w <= 100)) return { error: "Weighting is a percentage, 0 to 100" };
    data.weighting = w;
  }
  for (const [k, max, label] of [["wordLimit", 20000, "Word limit"], ["charLimit", 100000, "Character limit"]] as const) if (has(k)) {
    const n = posInt(b[k], max);
    if (Number.isNaN(n)) return { error: `${label} is a whole number` };
    data[k] = n;
  }
  if (has("guidance")) data.guidance = text(b.guidance, 3000);
  if ("ownerId" in b) {
    const o = b.ownerId === "" || b.ownerId == null ? null : Number(b.ownerId);
    if (o !== null && !(await prisma.user.count({ where: { id: o, role: { in: ["admin", "member"] }, deactivatedAt: null } }))) return { error: "The owner must be a member of staff" };
    data.ownerId = o;
  }
  if ("dueAt" in b) data.dueAt = typeof b.dueAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.dueAt) ? ukTimeOn(b.dueAt, 17) : null; // 5pm UK time, summer or winter (round 4 audit)
  return { data };
}
