// Tenders and bids, stage 4 (4 Dec 2026): a bid's forms, server side. Anyone who can see the
// tender fills them in; deleting a form is for directors, BD and the bid lead (as with questions).
// Fields fill from the company we're bidding as (its company profile) and the compliance register.
import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseTurnover } from "@/lib/tenderLibraryCore";
import { docBytes, jobRunning, type Bid } from "@/lib/bid";
import { fillExcel, fillWord } from "@/lib/bidFill";
export { blankCell, fillExcel, fillWord } from "@/lib/bidFill";
import {
  SOURCES, SOURCE_BY_KEY, isFormKind, isSource, parseAnchor, resolveSource, sourceLine,
  type Fill, type FillItem, type FillProfile,
} from "@/lib/bidFormsCore";

export const formReadKey = (tenderId: number) => `bidFormRead:${tenderId}`;
export const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const EXCEL = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** The company we're bidding as (chosen on the bid, else the first with a profile, else the first) and what fills from it. */
export async function fillContext(tenderId: number) {
  const [tender, entities, items] = await Promise.all([
    prisma.tender.findUnique({ where: { id: tenderId }, select: { bidEntityId: true } }),
    prisma.entity.findMany({ where: { archived: false }, select: { id: true, name: true, shortName: true, address: true, phone: true, companyProfile: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.complianceItem.findMany({ where: { archived: false }, select: { id: true, entityId: true, category: true, name: true, issuer: true, reference: true, cover: true, expiresAt: true, reviewAt: true, version: true } }),
  ]);
  const e = entities.find(x => x.id === tender?.bidEntityId) ?? entities.find(x => x.companyProfile) ?? entities[0] ?? null;
  let profile: FillProfile | null = null;
  if (e?.companyProfile) {
    const p = e.companyProfile;
    profile = { ...p, legalName: p.legalName ?? e.name, turnover: parseTurnover(p.turnover) };
  } else if (e) profile = { legalName: e.name, registeredAddress: e.address, phone: e.phone, turnover: [] };
  return {
    entityId: e?.id ?? null, profile, items: items as FillItem[],
    entities: entities.map(x => ({ id: x.id, name: x.name, shortName: x.shortName, hasProfile: !!x.companyProfile })),
  };
}
type Ctx = Awaited<ReturnType<typeof fillContext>>;

/** Fill every field a person hasn't filled in, from the Hub. Returns how many changed. */
export async function refill(tenderId: number, onlyFormId?: number, ctx?: Ctx) {
  const c = ctx ?? (await fillContext(tenderId));
  const fields = await prisma.bidFormField.findMany({ where: { form: { tenderId, ...(onlyFormId ? { id: onlyFormId } : {}) }, status: { not: "done" } } });
  const now = new Date();
  const changes = [];
  for (const f of fields) {
    const fill = resolveSource(f.source, c, now);
    // Typed-in fields and declarations keep whatever's there until a person fills them
    const personal = SOURCE_BY_KEY[f.source] && "person" in SOURCE_BY_KEY[f.source];
    const value = personal ? f.value : fill.value;
    if (value !== f.value || fill.status !== f.status || fill.complianceItemId !== f.complianceItemId) {
      changes.push(prisma.bidFormField.update({ where: { id: f.id }, data: { value, status: fill.status, complianceItemId: fill.complianceItemId } }));
    }
  }
  if (changes.length) await prisma.$transaction(changes);
  return changes.length;
}

/** One form on this bid, or the error to send. */
export async function formFor(b: Bid, raw: string) {
  const id = Number(raw);
  const form = Number.isInteger(id) ? await prisma.bidForm.findFirst({ where: { id, tenderId: b.tender.id }, include: { document: { select: { id: true, name: true, mime: true, fileKey: true, data: true } } } }) : null;
  if (!form) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { form };
}

/** Everything the bid's Forms page shows. */
export async function formsData(b: Bid) {
  const ctx = await fillContext(b.tender.id);
  const [forms, documents] = await Promise.all([
    prisma.bidForm.findMany({
      where: { tenderId: b.tender.id }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      include: {
        document: { select: { id: true, name: true, mime: true } },
        fields: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { complianceItem: { select: { id: true, name: true, _count: { select: { documents: true } } } }, updatedBy: { select: { id: true, name: true } } } },
      },
    }),
    prisma.buyerDocument.findMany({ where: { tenderId: b.tender.id, mime: { in: ["application/pdf", "application/msword", WORD, EXCEL] } }, select: { id: true, name: true, mime: true, kind: true }, orderBy: { receivedAt: "desc" } }),
  ]);
  const now = new Date();
  return {
    forms: forms.map(f => ({
      id: f.id, name: f.name, kind: f.kind, document: f.document,
      canDownload: !!f.document && (f.document.mime === WORD || f.document.mime === EXCEL),
      fields: f.fields.map(x => {
        const fill: Fill | null = x.status === "done" ? null : resolveSource(x.source, ctx, now);
        return {
          id: x.id, part: x.part, label: x.label, hint: x.hint, source: x.source, value: x.value, status: x.status, anchor: x.anchor,
          from: sourceLine(x, fill), complianceItem: x.complianceItem ? { id: x.complianceItem.id, name: x.complianceItem.name, documents: x.complianceItem._count.documents } : null,
          updatedBy: x.updatedBy, updatedAt: x.updatedAt.toISOString(),
        };
      }),
    })),
    documents,
    entities: ctx.entities, entityId: ctx.entityId,
    sources: SOURCES.map(s => ({ key: s.key, label: s.label, group: s.group })),
    canApprove: b.canApprove, reading: jobRunning(formReadKey(b.tender.id)),
  };
}

const text = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) || null : null);

/** A field's details from a form (label, part, hint, source, anchor). */
export function fieldInput(b: Record<string, unknown>, creating: boolean): { data: Record<string, unknown> } | { error: string } {
  const has = (k: string) => creating || k in b;
  const data: Record<string, unknown> = {};
  if (has("label")) { const l = text(b.label, 300); if (!l) return { error: "Give the field a label" }; data.label = l; }
  if (has("part")) data.part = text(b.part, 200);
  if (has("hint")) data.hint = text(b.hint, 2000);
  if (has("source")) { const s = b.source ?? "manual"; if (!isSource(s)) return { error: "Pick where it comes from" }; data.source = s; }
  if ("anchor" in b) {
    const a = text(b.anchor, 60);
    if (a && !parseAnchor(a)) return { error: "The cell should look like C7 or Sheet1!C7" };
    data.anchor = a;
  }
  return { data };
}

/** Make a form with these fields, then fill it. */
export async function createForm(tenderId: number, name: string, kind: string, fields: { part?: string | null; label: string; hint?: string | null; source?: string; anchor?: string | null }[], documentId: number | null = null) {
  const last = await prisma.bidForm.aggregate({ where: { tenderId }, _max: { sortOrder: true } });
  const form = await prisma.bidForm.create({
    data: {
      tenderId, name: name.slice(0, 200), kind: isFormKind(kind) ? kind : "other", documentId, sortOrder: (last._max.sortOrder ?? 0) + 1,
      fields: { create: fields.slice(0, 300).map((f, i) => ({ part: f.part?.slice(0, 200) || null, label: f.label.slice(0, 300), hint: f.hint?.slice(0, 2000) || null, source: isSource(f.source) ? f.source : "manual", anchor: parseAnchor(f.anchor) ? f.anchor : null, sortOrder: i + 1 })) },
    },
  });
  await refill(tenderId, form.id);
  return form.id;
}

// ── The buyer's form, filled in ───────────────────────────────────────────────

/** The buyer's form with our answers in it. */
export async function filledForm(form: { document: { name: string; mime: string; fileKey: string | null; data: string } | null }, fields: { label: string; value: string; anchor: string | null }[]) {
  const d = form.document;
  if (!d || (d.mime !== WORD && d.mime !== EXCEL)) return null;
  const buf = await docBytes(d);
  if (!buf) return null;
  return d.mime === WORD ? { ...(await fillWord(buf, fields)), name: d.name, mime: d.mime } : { ...(await fillExcel(buf, fields)), name: d.name, mime: d.mime };
}

/** An Excel form as text with cell addresses, so AI can say where each answer goes. */
export async function excelAsText(buf: Buffer, max = 150_000) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const out: string[] = [];
  for (const ws of wb.worksheets) {
    out.push(`=== Sheet "${ws.name}" ===`);
    ws.eachRow((row, r) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: false }, (cell, c) => { const t = String(cell.text ?? "").trim(); if (t) cells.push(`${ws.getColumn(c).letter}${r}: ${t.slice(0, 400)}`); });
      if (cells.length) out.push(cells.join(" | "));
    });
  }
  return out.join("\n").slice(0, max);
}
