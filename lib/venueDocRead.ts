// AI reads the venue files copied from OneDrive and fills the venue's cells (8 Dec 2026). Rules in
// lib/venueDocReadCore.ts. Runs from the background job after each sync; each file is read once per version
// (when it's new or changed in OneDrive), oldest first, so the newest document's values end up in the cells.
import type Anthropic from "@anthropic-ai/sdk";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { extractJson, nullable, objectSchema, pdfBlock } from "@/lib/claude";
import { loadFile } from "@/lib/storage";
import { touchVenue } from "@/lib/night-run-sync";
import { readVenueSizes } from "@/lib/venueSizes";
import { SPEC_INSTRUCTIONS, TECH_SPEC_ENTRIES, cleanTechSpecs, type SpecEntry } from "@/lib/venueParser";
import { MAX_READ_BYTES, MAX_TEXT_CHARS, READ_FIELDS, contactKey, kindHelp, plan, readSources, readable, summary, type Change } from "@/lib/venueDocReadCore";

export const docReadOn = () => !!process.env.ANTHROPIC_API_KEY;

const SCHEMA = objectSchema({
  values: {
    type: "array",
    description: "One entry per cell the document states a value for. Leave out anything it doesn't state.",
    items: objectSchema({
      field: { type: "string", enum: READ_FIELDS.map(f => f.key) },
      value: { type: "string" },
    }),
  },
  contacts: {
    type: "array",
    description: "Named people at this venue the document gives, with their job",
    items: objectSchema({
      name: { type: "string" },
      role: nullable("string"),
      email: nullable("string"),
      phone: nullable("string"),
    }),
  },
  techSpecs: TECH_SPEC_ENTRIES,
});
type Answer = {
  values: { field: string; value: string }[];
  contacts: { name: string; role: string | null; email: string | null; phone: string | null }[];
  techSpecs: SpecEntry[];
};

const FIELD_LIST = READ_FIELDS.map(f => `- ${f.key}: ${f.label}${f.hint ? ` (${f.hint})` : ""}; ${kindHelp(f.kind)}`).join("\n");

async function sheetText(buf: Buffer): Promise<string> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const out: string[] = [];
  wb.eachSheet(ws => {
    out.push(`## ${ws.name}`);
    ws.eachRow(row => {
      const cells = (row.values as unknown[]).slice(1).map(c => {
        if (c === null || c === undefined) return "";
        if (typeof c === "object") {
          const o = c as { text?: unknown; result?: unknown; richText?: { text: string }[] };
          if (o.richText) return o.richText.map(r => r.text).join("");
          return String(o.result ?? o.text ?? "");
        }
        return String(c);
      });
      if (cells.some(Boolean)) out.push(cells.join(" | "));
    });
  });
  return out.join("\n");
}

/** The file as something Claude can read, or why not (the venue fit check reads show documents with it too). */
export async function content(name: string, mime: string, buf: Buffer): Promise<Anthropic.Beta.BetaContentBlockParam | string> {
  const type = readable(name, mime);
  if (!type) return "This type of file can't be read";
  if (buf.length > MAX_READ_BYTES[type]) return "Too big to read";
  if (type === "pdf") return pdfBlock(buf.toString("base64"));
  if (type === "image") return { type: "image", source: { type: "base64", media_type: mime as "image/jpeg", data: buf.toString("base64") } };
  let text: string;
  if (type === "word") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mammoth = require("mammoth") as { extractRawText: (input: { buffer: Buffer }) => Promise<{ value: string }> };
    text = (await mammoth.extractRawText({ buffer: buf })).value;
  } else if (type === "sheet") text = await sheetText(buf);
  else text = buf.toString("utf8");
  if (!text.trim()) return "No text in it";
  return { type: "text", text: `File "${name}":\n\n${text.slice(0, MAX_TEXT_CHARS)}` };
}

type DocRow = { id: number; venueId: number; name: string; mime: string; file: string; fileKey: string | null; sourceModified: Date | null; sourceFolder: string | null };

/** Read one document into its venue. Never throws: the outcome is saved on the document. */
export async function readDocument(doc: DocRow): Promise<"read" | "skipped" | "failed"> {
  const modified = doc.sourceModified ?? new Date();
  const done = (data: { aiResult?: string | null; aiError?: string | null }) =>
    prisma.venueDocument.update({ where: { id: doc.id }, data: { aiReadModified: modified, aiReadAt: new Date(), aiResult: null, aiError: null, ...data } });
  try {
    const venue = await prisma.venue.findUnique({ where: { id: doc.venueId }, include: { detail: true, dropOff: true, contacts: true } });
    if (!venue) return "skipped";
    const buf = await loadFile(doc.fileKey, doc.file);
    if (!buf) { await done({ aiError: "The file couldn't be opened" }); return "failed"; }
    const block = await content(doc.name, doc.mime, buf);
    if (typeof block === "string") { await done({ aiResult: null, aiError: block === "This type of file can't be read" ? null : block }); return "skipped"; }

    const answer = await extractJson<Answer>({
      feature: "venue-onedrive-read",
      model: "claude-sonnet-5-5",
      maxTokens: 16000,
      content: [block, {
        type: "text",
        text: `This file is from the document folder of the venue "${venue.name}"${venue.city ? ` in ${venue.city}` : ""}${doc.sourceFolder ? `, subfolder "${doc.sourceFolder}"` : ""}. Fill in the venue's details from it.

Only give values the file clearly states for this venue. Never guess, estimate, work a value out from a drawing's scale, or carry over general advice. If the file is about another venue, a group-wide policy, or something unrelated (a form to fill in, a price list), give nothing for those parts. Leave out anything it doesn't state: blanks are never needed.

The cells, as "key: what it is; how to write the value":
${FIELD_LIST}

Contacts: named people who work at this venue, with their job, email and phone as given.

${SPEC_INSTRUCTIONS}`,
      }],
      schema: SCHEMA,
    });

    // Plan against the venue as it is now
    const current: Record<string, unknown> = {};
    for (const f of READ_FIELDS) {
      const row = f.table === "venue" ? venue : f.table === "detail" ? venue.detail : venue.dropOff;
      current[f.key] = (row as Record<string, unknown> | null)?.[f.field] ?? null;
    }
    const { changes, sources } = plan({ id: doc.id, name: doc.name, modified }, answer.values ?? [], current, readSources(venue.aiFieldSources));
    const of = (t: Change["table"]) => Object.fromEntries(changes.filter(c => c.table === t).map(c => [c.field, c.value]));
    const [base, detail, dropOff] = [of("venue"), of("detail"), of("dropOff")];

    // Tech spec lines: this file's lines replace the same lines (newer files are read later)
    const specs = cleanTechSpecs(answer.techSpecs);
    let specLines = 0;
    let techSpecs: string | undefined;
    if (Object.keys(specs).length) {
      let old: Record<string, Record<string, string>> = {};
      try { old = venue.techSpecs ? JSON.parse(venue.techSpecs) : {}; } catch { old = {}; }
      for (const [sec, lines] of Object.entries(specs)) for (const [k, v] of Object.entries(lines)) {
        if (old[sec]?.[k] !== v) { (old[sec] ??= {})[k] = v; specLines++; }
      }
      if (specLines) techSpecs = JSON.stringify(old);
    }

    // Contacts: the same name is updated with what the file gives; new names are added
    const byName = new Map(venue.contacts.map(c => [contactKey(c.name), c]));
    const contactOps = [];
    for (const c of answer.contacts ?? []) {
      const name = c.name?.trim().slice(0, 120);
      if (!name || !contactKey(name)) continue;
      const data = Object.fromEntries((["role", "email", "phone"] as const).map(k => [k, c[k]?.trim().slice(0, 200) || null]).filter(([, v]) => v)) as { role?: string; email?: string; phone?: string };
      const was = byName.get(contactKey(name));
      if (was) {
        if (Object.entries(data).some(([k, v]) => (was as Record<string, unknown>)[k] !== v)) contactOps.push(prisma.venueContact.update({ where: { id: was.id }, data }));
      } else {
        contactOps.push(prisma.venueContact.create({ data: { venueId: venue.id, name, ...data } }));
        byName.set(contactKey(name), { ...data, name } as never);
      }
    }

    await prisma.$transaction([
      prisma.venue.update({ where: { id: venue.id }, data: { ...base, ...(techSpecs ? { techSpecs } : {}), aiFieldSources: JSON.stringify(sources) } }),
      ...(Object.keys(detail).length ? [prisma.venueDetail.upsert({ where: { venueId: venue.id }, create: { venueId: venue.id, ...detail }, update: detail })] : []),
      ...(Object.keys(dropOff).length ? [prisma.venueDropOff.upsert({ where: { venueId: venue.id }, create: { venueId: venue.id, ...dropOff }, update: dropOff })] : []),
      ...contactOps,
    ]);
    // Sizes now filled no longer need checking
    if (changes.length || specLines) await readVenueSizes(venue.id).catch(() => null);
    if (changes.length || contactOps.length || specLines) await touchVenue(venue.id);
    await done({ aiResult: summary(changes.length, contactOps.length, specLines) });
    return "read";
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await done({ aiError: msg.slice(0, 300) }).catch(() => {});
    return "failed";
  }
}

/** Documents from OneDrive not yet read in their current version, per venue, oldest file first. */
export async function pendingDocs() {
  const rows = await prisma.venueDocument.findMany({
    where: { sourceItemId: { not: null } },
    select: { id: true, venueId: true, sourceModified: true, aiReadModified: true },
    orderBy: [{ venueId: "asc" }, { sourceModified: "asc" }, { id: "asc" }],
  });
  return rows.filter(r => !r.aiReadModified || (r.sourceModified && r.aiReadModified.getTime() < r.sourceModified.getTime()));
}

/**
 * Read waiting documents for up to `budgetMs`, three venues at a time (one venue's files in order, so the
 * newest wins). A file is only started while there's time left. Does nothing without an Anthropic key.
 */
export async function readPending(budgetMs = 120_000): Promise<{ read: number; failed: number; waiting: number }> {
  if (!docReadOn()) return { read: 0, failed: 0, waiting: 0 };
  const start = Date.now();
  const pending = await pendingDocs();
  const byVenue = new Map<number, number[]>();
  for (const p of pending) byVenue.set(p.venueId, [...(byVenue.get(p.venueId) ?? []), p.id]);
  const queue = [...byVenue.values()];
  let read = 0, failed = 0, tried = 0;
  async function worker() {
    for (let ids = queue.shift(); ids; ids = queue.shift()) {
      for (const id of ids) {
        if (Date.now() - start > budgetMs) return;
        const doc = await prisma.venueDocument.findUnique({ where: { id }, select: { id: true, venueId: true, name: true, mime: true, file: true, fileKey: true, sourceModified: true, sourceFolder: true } });
        tried++;
        if (!doc) continue;
        const r = await readDocument(doc);
        if (r === "read") read++; else if (r === "failed") failed++;
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return { read, failed, waiting: Math.max(0, pending.length - tried) };
}
