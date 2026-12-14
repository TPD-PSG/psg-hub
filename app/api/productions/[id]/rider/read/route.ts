// Production riders stage 6 (14 Dec 2026): AI reads an existing rider (PDF, Word or text) and fills the
// Rider tab's form. Nothing is saved: staff check it and press Save. Sizes it finds come back separately for
// Tour needs, each with the words it was read from. POST multipart "file": PSG staff who can open the show.
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { extractJson, nullable, objectSchema } from "@/lib/claude";
import { content, docReadOn } from "@/lib/venueDocRead";
import { MAX_READ_BYTES, readable } from "@/lib/venueDocReadCore";
import { NEED_FIELDS, READ_FIELD_LIST, cleanRead } from "@/lib/fitCheckCore";
import { CREW_PHASES, READ_KEYS, cleanRiderRead } from "@/lib/riderCore";

export const maxDuration = 120;

const SCHEMA = objectSchema({
  tourLabel: nullable("string", "The tour line on the cover, e.g. 'UK TOUR 2026/2027'"),
  company: { type: "array", description: "The touring company list", items: objectSchema({ count: nullable("integer"), role: { type: "string" } }) },
  running: { type: "array", description: "Estimated running times", items: objectSchema({ label: { type: "string", description: "e.g. Act One, Interval" }, text: { type: "string", description: "e.g. 65 minutes" } }) },
  crewCalls: {
    type: "array", description: "Each crew call: load in days, show call, load out",
    items: objectSchema({
      phase: { type: "string", enum: [...CREW_PHASES] },
      when: { type: "string", description: "The day and times as written, e.g. 'MONDAY 14:00 – 21:00'; empty if none" },
      lines: { type: "array", items: objectSchema({ dept: { type: "string" }, count: { type: "integer" } }) },
      note: { type: "string", description: "Words under this call, e.g. 'Both called 2.5 hours prior'; empty if none" },
    }),
  },
  power: { type: "array", description: "Power requirements, one line per department", items: objectSchema({ dept: { type: "string" }, supply: { type: "string", description: "e.g. 200A power lock" } }) },
  sections: {
    type: "array", description: "Every other section's wording, in the document's order",
    items: objectSchema({
      key: { type: "string", enum: [...READ_KEYS.map(k => k.key), "own"], description: "Which standard section this is, or \"own\" for a section of its own" },
      title: { type: "string" },
      body: { type: "string", description: "The section's words exactly as written, one line per line. Sub-headings on their own line." },
    }),
  },
  needs: {
    type: "array", description: "Sizes the show needs from a venue that the document states as figures. Leave out anything not stated.",
    items: objectSchema({
      field: { type: "string", enum: NEED_FIELDS.map(f => f.key) },
      value: { type: "number", description: "Millimetres for sizes, kilograms for weights, a count for numbers" },
      quote: { type: "string", description: "The exact words or figures this came from" },
    }),
  },
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return access.error;
  if (access.role !== "admin" && access.role !== "member") return NextResponse.json({ error: "Only PSG staff can do this" }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") return NextResponse.json({ error: "Choose a file" }, { status: 400 });
  const type = readable(file.name, file.type);
  if (!type || type === "image" || type === "sheet") return NextResponse.json({ error: "Use the rider as a PDF, Word file or text file" }, { status: 400 });
  if (file.size > MAX_READ_BYTES[type]) return NextResponse.json({ error: "That file is too big to read" }, { status: 400 });
  if (!docReadOn()) return NextResponse.json({ error: "Reading files isn't switched on" }, { status: 503 });

  const block = await content(file.name, file.type, Buffer.from(await file.arrayBuffer()));
  if (typeof block === "string") return NextResponse.json({ error: block }, { status: 400 });
  let answer: Record<string, unknown>;
  try {
    answer = await extractJson({
      feature: "rider-read",
      model: "claude-sonnet-5-5",
      maxTokens: 32000,
      content: [block, {
        type: "text",
        text: `This is a touring theatre show's technical rider. Copy it into the Hub's rider form.

Keep the document's own words: don't summarise, reword or add anything. Leave out the cover page, page numbers, "intentionally left blank" pages, drawings and the tour contact list (the Hub fills contacts in itself).

- tourLabel: the tour line from the cover.
- company, running, crewCalls and power are the tables of those sections. Crew call numbers go in lines as department and count ("6 STAGE" is dept "Stage", count 6).
- sections: every other section, in order, each with the standard key it matches (${READ_KEYS.map(k => `${k.key} = ${k.title}`).join("; ")}) or "own". The words around the crew call numbers (crew staying the same, wearing blacks, minimum call) are a section with key "crew".
- needs: only figures the document clearly states. Never guess or measure off a drawing. Convert to millimetres and kilograms (9.5 m = 9500, 26 t = 26000). The needs, as "key: what it is (unit)":
${READ_FIELD_LIST}`,
      }],
      schema: SCHEMA,
    });
  } catch {
    return NextResponse.json({ error: "The rider couldn't be read just now. Try again, or type it in." }, { status: 502 });
  }
  return NextResponse.json({ file: file.name, read: cleanRiderRead(answer), needs: cleanRead(answer.needs) });
}
