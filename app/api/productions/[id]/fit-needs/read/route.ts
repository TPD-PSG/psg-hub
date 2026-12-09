// Venue fit check part 3 (9 Dec 2026): AI reads a show's tech rider, ground plan or spec and suggests
// its needs. Nothing is saved: the suggestions fill the form for staff to check and save. Every value
// comes with the words it was read from; anything the document doesn't state is left blank.
// POST multipart "file": PSG staff who can open the production. Paid AI (same as other readers).
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { extractJson, nullable, objectSchema } from "@/lib/claude";
import { content, docReadOn } from "@/lib/venueDocRead";
import { MAX_READ_BYTES, readable } from "@/lib/venueDocReadCore";
import { NEED_FIELDS, READ_FIELD_LIST, cleanRead } from "@/lib/fitCheckCore";

export const maxDuration = 60;

const SCHEMA = objectSchema({
  values: {
    type: "array",
    description: "One entry per need the document clearly states. Leave out anything it doesn't state.",
    items: objectSchema({
      field: { type: "string", enum: NEED_FIELDS.map(f => f.key) },
      value: { type: "number", description: "Millimetres for sizes, kilograms for weights, a count for numbers" },
      quote: { type: "string", description: "The exact words or figures in the document this value comes from" },
    }),
  },
  note: nullable("string", "Anything a venue would need to know that has no box, in one or two short sentences, only if the document says it"),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  if (access.role !== "admin" && access.role !== "member") return NextResponse.json({ error: "Only PSG staff can do this" }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") return NextResponse.json({ error: "Choose a file" }, { status: 400 });
  const type = readable(file.name, file.type);
  if (!type) return NextResponse.json({ error: "Use a PDF, Word file, spreadsheet, photo or text file" }, { status: 400 });
  if (file.size > MAX_READ_BYTES[type]) return NextResponse.json({ error: "That file is too big to read" }, { status: 400 });
  if (!docReadOn()) return NextResponse.json({ error: "Reading files isn't switched on" }, { status: 503 });

  const block = await content(file.name, file.type, Buffer.from(await file.arrayBuffer()));
  if (typeof block === "string") return NextResponse.json({ error: block }, { status: 400 });
  let answer: { values: unknown; note: string | null };
  try {
    answer = await extractJson({
      feature: "venue-fit-read",
      model: "claude-sonnet-5-5",
      maxTokens: 4000,
      content: [block, {
        type: "text",
        text: `This is a touring theatre show's document (a tech rider, ground plan, set spec or similar). Read what the show needs from each venue it visits.

Only give values the document clearly states as figures. Never guess, estimate, measure off a drawing, or work a size out from a scale; if a figure isn't written, leave that need out. Give each value with the exact words or figures it came from. Convert to millimetres for sizes (e.g. 9.5 m = 9500, 30 ft = 9144) and kilograms for weights (e.g. 26 t = 26000).

The needs, as "key: what it is (unit)":
${READ_FIELD_LIST}

pieceWidthMm and pieceHeightMm are the biggest single piece of set that must go through the get-in door. truckLengthMm, truckHeightMm and truckWeightKg are for the show's trucks (the largest one).`,
      }],
      schema: SCHEMA,
    });
  } catch {
    return NextResponse.json({ error: "The file couldn't be read just now. Try again, or type the sizes in." }, { status: 502 });
  }
  const suggestions = cleanRead(answer.values);
  const note = typeof answer.note === "string" && answer.note.trim() ? answer.note.trim().slice(0, 500) : null;
  return NextResponse.json({ file: file.name, suggestions, note });
}
