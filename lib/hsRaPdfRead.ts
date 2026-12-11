// Group H&S import part 2 (11 Dec 2026): read a PDF of risk assessments with the AI reader, in the
// background (a long RAMS file takes more than a minute), into HsImportRead for the check screen.
// The reader only takes what the PDF states: scores only on the 1–5 scale, blanks left blank. Nothing is
// saved to the register, a show or the library until the person has checked it.
import { prisma } from "./prisma";
import { extractJson, nullable, objectSchema, pdfBlock } from "./claude";
import { PDF_MAX_PAGES, fromAiAnswer, guessPhase, importProblems, type AiAnswer } from "./hsRaImportCore";

export const pdfReadOn = () => !!process.env.ANTHROPIC_API_KEY;

/** How many pages, or null if it isn't a PDF that opens. */
export async function pdfPages(buf: Buffer): Promise<number | null> {
  try {
    const { getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    return pdf.numPages;
  } catch { return null; }
}

const yn = (what: string) => nullable("boolean", `true if the PDF says ${what} are affected, false if it says they aren't, null if it doesn't say`);
const SCORE = "1 to 5, only if the PDF gives this score as a number on a 1–5 scale (or the matching word); otherwise null. Never work it out from a combined risk factor or a different scale.";
const SCHEMA = objectSchema({
  isRiskAssessment: { type: "boolean", description: "false if this PDF isn't a risk assessment (or RAMS) at all" },
  note: nullable("string", "anything the person checking should know, e.g. 'Scores use a 1–3 scale, so they're left blank' or 'Pages 5–6 are a method statement, not read'; null if nothing"),
  ras: {
    type: "array",
    items: objectSchema({
      pages: nullable("string", "the PDF page or pages this assessment is on, e.g. '3' or '3–4'"),
      number: nullable("string", "the assessment's own number as printed, e.g. '2.1' or '1A'"),
      title: nullable("string", "the activity or operation assessed, as printed"),
      location: nullable("string"),
      description: nullable("string", "the description of the activity, as printed"),
      affected: objectSchema({ employees: yn("employees or staff"), contractors: yn("contractors"), public: yn("members of the public"), visitors: yn("visitors"), pregnant: yn("pregnant women"), young: yn("young people") }),
      hazards: {
        type: "array",
        items: objectSchema({
          hazard: nullable("string"), effects: nullable("string", "possible effects or harm"),
          likelihood: nullable("integer", `likelihood before controls: ${SCORE}`), severity: nullable("integer", `severity before controls: ${SCORE}`),
          controls: nullable("string", "the control measures, one a line, worded as printed"),
          furtherAction: nullable("string", "further action required and its timescale, as printed"),
          revisedLikelihood: nullable("integer", `likelihood after controls: ${SCORE}`), revisedSeverity: nullable("integer", `severity after controls: ${SCORE}`),
        }),
      },
      assessedName: nullable("string", "the name of whoever assessed or wrote it, as printed"),
      assessedPosition: nullable("string"),
      assessedDate: nullable("string", "the date it was assessed or signed, as YYYY-MM-DD, only if printed"),
    }),
  },
});

const PROMPT = `This PDF holds one or more health and safety risk assessments (often a RAMS file for a theatre show). List each separate risk assessment in it, in order, with its hazards.

Only give what the PDF clearly states. Never guess, fill in, improve or summarise: copy the wording as printed. Leave anything it doesn't state as null.
- Scores: PSG uses likelihood × severity, each 1–5 (likelihood 1 very unlikely … 5 very likely; severity 1 insignificant … 5 catastrophic). Give a score only where the PDF prints it on that scale. If it uses another scale, a single combined score, or High/Medium/Low only, leave the scores null and say so in the note.
- Control measures: one measure a line, as printed.
- Signatures: give a name only if it's printed or typed, not for an empty "Assessed by" line or a placeholder such as "PM NAME".
- Leave out pages that aren't risk assessments (cover pages, contents, method statements, maps) and mention them in the note.`;

/** Start reading a PDF; returns the read's id at once and finishes in the background. */
export async function startPdfRead(userId: number, fileName: string, buf: Buffer, later: (fn: () => Promise<void>) => void): Promise<number> {
  const row = await prisma.hsImportRead.create({ data: { userId, fileName: fileName.slice(0, 150) } });
  later(async () => {
    try {
      const answer = await extractJson<AiAnswer>({
        feature: "hs-ra-pdf-import", model: "claude-sonnet-5-5", maxTokens: 32000,
        content: [pdfBlock(buf.toString("base64")), { type: "text", text: PROMPT }], schema: SCHEMA,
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
