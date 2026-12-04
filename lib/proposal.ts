// Tenders and bids, stage 5 (4 Dec 2026): the proposal, server side. Anyone who can see the tender
// edits the outline; deleting a saved PDF is for directors, BD and the bid lead. Pulled sections
// are worked out fresh every time, so an answer changed in Questions changes the proposal too.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile, removeFile } from "@/lib/storage";
import type { Bid } from "@/lib/bid";
import { caseStudyText, compareNumbers, rankLibrary } from "@/lib/bidCore";
import { parseTurnover } from "@/lib/tenderLibraryCore";
import { IMAGE_MAX, IMAGE_TYPES, idList, placeholders, titleFromQuestion, type SectionKind } from "@/lib/proposalCore";

const PERSON = { select: { id: true, name: true } };

/** One section on this bid, or the error to send. */
export async function sectionFor(b: Bid, raw: string) {
  const id = Number(raw);
  const s = Number.isInteger(id) ? await prisma.proposalSection.findFirst({ where: { id, tenderId: b.tender.id } }) : null;
  if (!s) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { s };
}

const fmtDay = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
const COMPLIANCE_IN_PROPOSAL = ["insurance", "accreditation", "policy", "certificate"];

/** The company we're bidding as: the one picked on Forms, else the first with a profile. */
async function bidCompany(tenderId: number) {
  const [t, entities] = await Promise.all([
    prisma.tender.findUnique({ where: { id: tenderId }, select: { bidEntityId: true } }),
    prisma.entity.findMany({ where: { archived: false }, select: { id: true, name: true, companyProfile: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  return entities.find(e => e.id === t?.bidEntityId) ?? entities.find(e => e.companyProfile) ?? entities[0] ?? null;
}

/** Everything the Proposal page and its PDF need: the outline with each section's words worked out. */
export async function proposalData(b: Bid, now = new Date()) {
  const tenderId = b.tender.id;
  const [rows, questions, library, cases, cvs, company, items, pricing, versions] = await Promise.all([
    prisma.proposalSection.findMany({ where: { tenderId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    prisma.bidQuestion.findMany({ where: { tenderId }, select: { id: true, number: true, wording: true, answer: true, status: true, sortOrder: true } }),
    prisma.libraryAnswer.findMany({ where: { archived: false }, select: { id: true, title: true, topic: true, text: true }, orderBy: { title: "asc" } }),
    prisma.caseStudy.findMany({ where: { archived: false }, select: { id: true, title: true, client: true, venue: true, startDate: true, audience: true, sectors: true, whatWeDid: true, results: true, okToName: true }, orderBy: [{ startDate: "desc" }, { id: "desc" }] }),
    prisma.bidCv.findMany({ where: { archived: false }, select: { id: true, name: true, role: true, summary: true, experience: true, qualifications: true }, orderBy: { name: "asc" } }),
    bidCompany(tenderId),
    prisma.complianceItem.findMany({ where: { archived: false, category: { in: COMPLIANCE_IN_PROPOSAL } }, select: { id: true, entityId: true, category: true, name: true, issuer: true, cover: true, expiresAt: true, version: true }, orderBy: [{ category: "asc" }, { name: "asc" }] }),
    prisma.bidFormField.findMany({ where: { form: { tenderId, kind: "pricing" }, value: { not: "" } }, select: { label: true, value: true }, orderBy: [{ form: { sortOrder: "asc" } }, { sortOrder: "asc" }, { id: "asc" }] }),
    prisma.proposalVersion.findMany({ where: { tenderId }, select: { id: true, name: true, size: true, createdAt: true, createdBy: PERSON }, orderBy: { createdAt: "desc" } }),
  ]);
  questions.sort((x, y) => x.sortOrder - y.sortOrder || compareNumbers(x.number, y.number));
  const qById = new Map(questions.map(q => [q.id, q]));
  const libById = new Map(library.map(l => [l.id, l]));
  const caseById = new Map(cases.map(c => [c.id, c]));
  const cvById = new Map(cvs.map(c => [c.id, c]));
  const profile = company?.companyProfile ?? null;
  const companyName = profile?.legalName ?? company?.name ?? "Production Solutions Group";
  // In-date items for the company we're bidding as, plus the group's own
  const inDate = items.filter(i => (!i.expiresAt || i.expiresAt > now) && (i.entityId === null || !company || i.entityId === company.id));

  const sections = rows.map(s => {
    const intro = s.text.trim();
    let body = "", source = "Written for this bid", warn: string | null = null;
    const kind = s.kind as SectionKind;
    switch (kind) {
      case "question": {
        const q = s.questionId ? qById.get(s.questionId) : null;
        if (!q) { source = "Question removed"; warn = "Pick the question this section answers"; break; }
        source = `From Question ${q.number}`;
        body = [intro, q.answer.trim()].filter(Boolean).join("\n\n");
        if (!q.answer.trim()) warn = "This question hasn't been answered yet";
        else if (q.status !== "ready") warn = "This answer isn't approved yet";
        break;
      }
      case "library": {
        const l = s.libraryAnswerId ? libById.get(s.libraryAnswerId) : null;
        if (!l) { source = "Library answer removed"; warn = "Pick a library answer"; break; }
        source = "From library";
        body = [intro, l.text.trim()].filter(Boolean).join("\n\n");
        break;
      }
      case "about": {
        source = "From library";
        const t = parseTurnover(profile?.turnover)[0];
        const facts = [
          profile?.founded ? `- Founded in ${profile.founded}` : null,
          profile?.employees ? `- ${profile.employees} people` : null,
          t ? `- Turnover ${t.year}: £${t.amount.toLocaleString("en-GB")}` : null,
          profile?.website ? `- ${profile.website}` : null,
        ].filter(Boolean).join("\n");
        body = [intro || profile?.about?.trim() || "", facts].filter(Boolean).join("\n\n");
        if (!profile?.about && !intro) warn = "Add an \"about us\" to the company profile in the Library, or write one here";
        break;
      }
      case "cases": {
        const picked = idList(s.caseIds).map(id => caseById.get(id)).filter(c => !!c);
        source = `${picked.length} picked from library`;
        body = [intro, ...picked.map(c => {
          const [head, ...rest] = caseStudyText(c).split("\n\n");
          return [`## ${head.replace(/^Case study:\s*/, "")}`, ...rest].join("\n\n");
        })].filter(Boolean).join("\n\n");
        if (!picked.length) warn = "Pick case studies from the library";
        break;
      }
      case "team": {
        const picked = idList(s.cvIds).map(id => cvById.get(id)).filter(c => !!c);
        source = "From CVs";
        body = [intro, ...picked.map(c => [`## ${c.name}${c.role ? `, ${c.role}` : ""}`, c.summary, c.qualifications ? `Qualifications: ${c.qualifications}` : null].filter(Boolean).join("\n\n"))].filter(Boolean).join("\n\n");
        if (!picked.length) warn = "Pick people from the CVs";
        break;
      }
      case "policies": {
        source = "From the compliance register";
        const line = (i: (typeof inDate)[number]) => `- ${i.name}${i.cover ? `: ${i.cover}` : ""}${i.issuer ? ` (${i.issuer})` : ""}${i.expiresAt ? `, valid to ${fmtDay(i.expiresAt)}` : i.version ? `, ${i.version}` : ""}`;
        const group = (cat: string, head: string) => { const xs = inDate.filter(i => i.category === cat); return xs.length ? [`## ${head}`, xs.map(line).join("\n")].join("\n\n") : ""; };
        body = [intro, group("insurance", "Insurance"), group("accreditation", "Accreditations"), group("certificate", "Certificates"), group("policy", "Policies")].filter(Boolean).join("\n\n");
        if (!inDate.length) warn = "Nothing in date in the compliance register";
        break;
      }
      case "price": {
        if (pricing.length) source = "From pricing schedule";
        body = [intro, pricing.map(f => `- ${f.label}: ${f.value}`).join("\n")].filter(Boolean).join("\n\n");
        if (!body) warn = "Write the price summary, or fill in the pricing schedule on Forms";
        break;
      }
      case "cover":
        source = "Cover page";
        body = intro;
        break;
      default:
        body = intro;
        if (!body) warn = "Nothing written yet";
    }
    return {
      id: s.id, kind: s.kind, title: s.title, subtitle: s.subtitle, text: s.text,
      questionId: s.questionId, libraryAnswerId: s.libraryAnswerId, caseIds: idList(s.caseIds), cvIds: idList(s.cvIds),
      image: s.imageMime ? { name: s.imageName, v: s.updatedAt.getTime() } : null,
      source, body, warn, placeholders: placeholders(body).length + placeholders(s.title).length + placeholders(s.subtitle).length,
    };
  });

  return {
    sections,
    tender: { id: tenderId, title: b.tender.title, buyer: b.tender.buyer, closesAt: b.tender.closesAt },
    company: companyName,
    options: {
      questions: questions.map(q => ({ id: q.id, number: q.number, title: titleFromQuestion(q.wording), status: q.status })),
      library: library.map(l => ({ id: l.id, title: l.title, topic: l.topic })),
      cases: cases.map(c => ({ id: c.id, title: c.okToName ? c.title : `${c.title} (not cleared to name)` })),
      cvs: cvs.map(c => ({ id: c.id, name: c.name, role: c.role })),
    },
    versions,
    canApprove: b.canApprove,
  };
}
export type ProposalData = Awaited<ReturnType<typeof proposalData>>;

/** The starting outline (the mock-up's): cover, summary, about us, one section per question, team,
 *  two case studies that fit the brief, policies and price. Only when the proposal is empty. */
export async function startOutline(b: Bid) {
  const tenderId = b.tender.id;
  if (await prisma.proposalSection.count({ where: { tenderId } })) return false;
  const [questions, cases, cvs] = await Promise.all([
    prisma.bidQuestion.findMany({ where: { tenderId }, select: { id: true, number: true, wording: true, sortOrder: true } }),
    prisma.caseStudy.findMany({ where: { archived: false }, select: { id: true, title: true, sectors: true, whatWeDid: true, results: true, venue: true }, orderBy: [{ startDate: "desc" }, { id: "desc" }] }),
    prisma.bidCv.findMany({ where: { archived: false }, select: { id: true }, orderBy: { name: "asc" }, take: 6 }),
  ]);
  questions.sort((x, y) => x.sortOrder - y.sortOrder || compareNumbers(x.number, y.number));
  const want = { wording: `${b.tender.title} ${b.tender.summary ?? ""} ${b.tender.venue ?? ""}`, guidance: null };
  const ranked = rankLibrary(want, cases.map(c => ({ ...c, text: c.whatWeDid, topic: c.sectors, extra: `${c.results ?? ""} ${c.venue ?? ""}` })), 2);
  const pickedCases = (ranked.length ? ranked : cases.slice(0, 2)).map(c => c.id);
  const rows: { kind: SectionKind; title: string; subtitle?: string | null; questionId?: number; caseIds?: string; cvIds?: string }[] = [
    { kind: "cover", title: b.tender.title, subtitle: b.tender.buyer ? `Prepared for ${b.tender.buyer}` : null },
    { kind: "summary", title: "Executive summary" },
    { kind: "about", title: "About us" },
    ...questions.map(q => ({ kind: "question" as const, title: titleFromQuestion(q.wording), questionId: q.id })),
    { kind: "team", title: "Your team", cvIds: JSON.stringify(cvs.map(c => c.id)) },
    { kind: "cases", title: "Case studies", caseIds: JSON.stringify(pickedCases) },
    { kind: "policies", title: "Health, safety and sustainability" },
    { kind: "price", title: "Price summary" },
  ];
  await prisma.proposalSection.createMany({ data: rows.map((r, i) => ({ tenderId, sortOrder: i, ...r })) });
  return true;
}

// ── Section fields from a form ────────────────────────────────────────────────

const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : null);

export async function sectionFields(tenderId: number, body: Record<string, unknown>): Promise<{ data: Record<string, unknown> } | { error: string }> {
  const data: Record<string, unknown> = {};
  if ("title" in body) {
    const t = str(body.title, 160)?.trim();
    if (!t) return { error: "Give the section a heading" };
    data.title = t;
  }
  if ("subtitle" in body) data.subtitle = str(body.subtitle, 240)?.trim() || null;
  if ("text" in body) data.text = str(body.text, 60000) ?? "";
  if ("questionId" in body) {
    const id = body.questionId == null || body.questionId === "" ? null : Number(body.questionId);
    if (id !== null && !(await prisma.bidQuestion.count({ where: { id, tenderId } }))) return { error: "Pick one of this bid's questions" };
    data.questionId = id;
  }
  if ("libraryAnswerId" in body) {
    const id = body.libraryAnswerId == null || body.libraryAnswerId === "" ? null : Number(body.libraryAnswerId);
    if (id !== null && !(await prisma.libraryAnswer.count({ where: { id, archived: false } }))) return { error: "Pick a library answer" };
    data.libraryAnswerId = id;
  }
  const list = async (key: "caseIds" | "cvIds") => {
    if (!(key in body)) return null;
    const raw = Array.isArray(body[key]) ? (body[key] as unknown[]).map(Number).filter(Number.isInteger).slice(0, 20) : [];
    const found = key === "caseIds"
      ? await prisma.caseStudy.findMany({ where: { id: { in: raw }, archived: false }, select: { id: true } })
      : await prisma.bidCv.findMany({ where: { id: { in: raw }, archived: false }, select: { id: true } });
    const ok = new Set(found.map(x => x.id));
    return JSON.stringify([...new Set(raw)].filter(id => ok.has(id)));
  };
  const c = await list("caseIds"); if (c !== null) data.caseIds = c;
  const v = await list("cvIds"); if (v !== null) data.cvIds = v;
  return { data };
}

// ── Pictures and saved PDFs ───────────────────────────────────────────────────

export async function setSectionImage(s: { id: number; imageKey: string | null }, file: File) {
  if (!IMAGE_TYPES.includes(file.type)) return { error: "Use a PNG or JPEG picture" };
  if (file.size > IMAGE_MAX) return { error: "Pictures can be up to 8 MB" };
  const saved = await saveFile("proposal", file.name, Buffer.from(await file.arrayBuffer()), file.type);
  await prisma.proposalSection.update({ where: { id: s.id }, data: { imageName: file.name.slice(0, 200), imageMime: file.type, imageKey: saved.key, imageData: saved.key ? "" : (saved.base64 ?? "") } });
  if (s.imageKey && s.imageKey !== saved.key) await removeFile(s.imageKey).catch(() => {});
  return { ok: true };
}

export async function clearSectionImage(s: { id: number; imageKey: string | null }) {
  await prisma.proposalSection.update({ where: { id: s.id }, data: { imageName: null, imageMime: null, imageKey: null, imageData: "" } });
  if (s.imageKey) await removeFile(s.imageKey).catch(() => {});
}
