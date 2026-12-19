// Copies of what the Hub sends out (19 Dec 2026, Toby: "we should probably keep copies of everything we send
// out"). sendEmail calls keepSent after an email has gone: every email with a document attached is kept, and
// any email a sender tags with `keep` (reminders, storage quotes). `keep: false` never keeps (tests to staff).
// Sign-in and password emails have no attachments and aren't tagged, so they're never kept.
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";

/** What an email is about, for finding it again: kind ("invoice", "statement", ...) and the records it's for. */
export type Keep = { kind: string; refs?: string[]; byId?: number | null };

export const KIND_LABELS: Record<string, string> = {
  invoice: "Invoice", statement: "Statement", reminder: "Payment reminder", remittance: "Remittance",
  "hire-quote": "Hire quote", "storage-quote": "Storage quote", "call-sheet": "Call sheet", schedule: "Production schedule",
  "show-pack": "H&S show pack", rider: "Technical rider", cdm: "CDM letter", "crew-pack": "Crew info pack",
  "marketing-report": "Marketing report", recruitment: "Recruitment", document: "Other document", test: "Test",
};

/** Finance staff see what Finance sends; everything else (call sheets, recruitment, ...) only admins. */
export const FINANCE_KINDS = ["invoice", "statement", "reminder", "remittance", "hire-quote", "storage-quote"];
export const kindsFor = (admin: boolean) => (admin ? null : FINANCE_KINDS);

const refsText = (refs: string[] = []) => (refs.length ? `,${[...new Set(refs)].map(r => r.replace(/,/g, "")).join(",")},` : "");

type Att = { name: string; contentType: string; base64: string; contentId?: string };

/** Should this email be kept? Tagged ones always; untagged ones when they carry a real document. */
export function shouldKeep(keep: Keep | false | undefined, attachments: Att[] | undefined) {
  if (keep === false) return false;
  if (keep) return true;
  return (attachments ?? []).some(a => !a.contentId && a.contentType !== "text/calendar");
}

/** Saves a copy of an email that has just gone. Never throws: a copy that can't be kept never stops a send. */
export async function keepSent(x: { keep?: Keep; to: string[]; cc?: string[]; from?: string | null; subject: string; html: string; attachments?: Att[] }) {
  try {
    const files = (x.attachments ?? []).filter(a => !a.contentId);
    const doc = await prisma.sentDocument.create({
      data: {
        kind: x.keep?.kind ?? "document", refs: refsText(x.keep?.refs), subject: x.subject.slice(0, 500), html: x.html.slice(0, 500_000),
        sentTo: x.to.join(", ").slice(0, 1000), cc: x.cc?.length ? x.cc.join(", ").slice(0, 1000) : null, fromAddr: x.from ?? null, byId: x.keep?.byId ?? null,
      },
    });
    for (const a of files) {
      const buf = Buffer.from(a.base64, "base64");
      const saved = await saveFile("sent", a.name || "attachment", buf, a.contentType);
      await prisma.sentAttachment.create({ data: { docId: doc.id, name: (a.name || "attachment").slice(0, 200), mime: a.contentType.slice(0, 100), size: buf.length, fileKey: saved.key, fileData: saved.base64 } });
    }
    return doc.id;
  } catch (e) {
    console.error("[sent copies] not kept", e instanceof Error ? e.message : e);
    return null;
  }
}
