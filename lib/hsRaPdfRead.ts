// Group H&S import part 2 (11 Dec 2026): read a PDF of risk assessments with the AI reader, in the
// background (a long RAMS file takes more than a minute), into HsImportRead for the check screen.
// The reader only takes what the PDF states: scores only on the 1–5 scale, blanks left blank. Nothing is
// saved to the register, a show or the library until the person has checked it.
import { prisma } from "./prisma";
import { extractJson, pdfBlock } from "./claude";
import { AI_SCHEMA, PDF_MAX_PAGES, fromAiAnswer, guessPhase, importProblems, type AiAnswer } from "./hsRaImportCore";

export const pdfReadOn = () => !!process.env.ANTHROPIC_API_KEY;

/** How many pages, or null if it isn't a PDF that opens. */
export async function pdfPages(buf: Buffer): Promise<number | null> {
  try {
    const { getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    return pdf.numPages;
  } catch { return null; }
}

const PROMPT = `This PDF holds one or more health and safety risk assessments (often a RAMS file for a theatre show). List each separate risk assessment in it, in order, with its hazards.

Only give what the PDF clearly states. Never guess, fill in, improve or summarise: copy the wording as printed. Leave anything it doesn't state empty: an empty string for text, 0 for a score, "not stated" for who is affected.
- Scores: PSG uses likelihood × severity, each 1–5 (likelihood 1 very unlikely … 5 very likely; severity 1 insignificant … 5 catastrophic). Give a score only where the PDF prints it on that scale. If it uses another scale, a single combined score, or High/Medium/Low only, leave the scores at 0 and say so in the note.
- Control measures: one measure a line, as printed.
- Signatures: give a name only if it's printed or typed, not for an empty "Assessed by" line or a placeholder such as "PM NAME".
- Hazards: list every hazard row printed, all the way to the end, never a sample or just the first few. If the form has tick boxes marking which hazards apply, list only the ticked ones and say so in the note.
- Leave out pages that aren't risk assessments (cover pages, contents, method statements, maps) and mention them in the note.`;

/** Start reading a PDF; returns the read's id at once and finishes in the background. */
export async function startPdfRead(userId: number, fileName: string, buf: Buffer, later: (fn: () => Promise<void>) => void): Promise<number> {
  const row = await prisma.hsImportRead.create({ data: { userId, fileName: fileName.slice(0, 150) } });
  later(async () => {
    try {
      const answer = await extractJson<AiAnswer>({
        feature: "hs-ra-pdf-import", model: "claude-sonnet-5-5", maxTokens: 64000, effort: "medium", // runs in the background, so no 60s limit; at low it stopped after a few hazards
        content: [pdfBlock(buf.toString("base64")), { type: "text", text: PROMPT }], schema: AI_SCHEMA,
      });
      const { ras, note } = fromAiAnswer(answer);
      await prisma.hsImportRead.update({ where: { id: row.id }, data: { status: "done", result: JSON.stringify({ ras, note }) } });
    } catch (e) {
      await prisma.hsImportRead.update({ where: { id: row.id }, data: { status: "failed", error: (e instanceof Error ? e.message : "The PDF couldn't be read").slice(0, 300) } }).catch(() => {});
    }
  });
  return row.id;
}

/** A read for the check screen, in the same shape as an Excel read; only the person who started it sees it. */
export async function pdfReadFor(id: number, userId: number) {
  const row = await prisma.hsImportRead.findFirst({ where: { id, userId } });
  if (!row) return null;
  // A read that never finished (the server restarted mid-read) is given up on after 15 minutes.
  if (row.status === "reading" && Date.now() - +row.createdAt > 15 * 60_000) return { status: "failed" as const, error: "The read didn't finish. Try the PDF again." };
  if (row.status === "failed") return { status: "failed" as const, error: row.error ?? "The PDF couldn't be read" };
  if (row.status === "reading") return { status: "reading" as const };
  const { ras, note } = JSON.parse(row.result ?? "{}") as ReturnType<typeof fromAiAnswer>;
  return { status: "done" as const, fileName: row.fileName, show: null, venue: null, note, skipped: [], fromPdf: true, ras: (ras ?? []).map(ra => ({ ...ra, phase: guessPhase(ra.title), problems: importProblems(ra) })) };
}

export { PDF_MAX_PAGES };
