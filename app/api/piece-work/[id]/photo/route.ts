// A photo on a piece's work, kept with the build's photos. kind "test": the test assembly, when
// build work is marked complete. kind "check": scenic work submitted for internal checks, with a
// note; it puts "Check [piece] scenic finish" on the PM's to-do list.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storePhotos } from "@/lib/spaceBoard";
import { workerForWork, piecesView, checkTasks } from "@/lib/pieceServer";
import { submitBlock, stageOfDepartment } from "@/lib/pieceWork";
import { departmentLabel } from "@/lib/staffing";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await workerForWork(Number((await params).id));
  if ("error" in o) return o.error;
  const { w, work } = o;
  const form = await req.formData().catch(() => null);
  const kind = form?.get("kind");
  const file = form?.get("photo");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Add a photo" }, { status: 400 });
  const note = String(form?.get("note") ?? "").trim().slice(0, 2000) || null;
  if (kind === "check") {
    const open = await prisma.pieceIssue.count({ where: { partId: work.partId, department: work.department, status: "open" } });
    const why = submitBlock(work, open);
    if (why) return NextResponse.json({ error: why }, { status: 409 });
  } else if (kind !== "test" || work.department === "scenic") return NextResponse.json({ error: "A test-assembly photo or a scenic check" }, { status: 400 });
  let rows;
  try { rows = await storePhotos([file], w.job.entityId, w.userId, { jobId: w.job.id, caption: `${kind === "check" ? "Scenic check" : `Test assembly (${departmentLabel(work.department)})`}: ${work.part.label}${note ? `. ${note}` : ""}`.slice(0, 200) }); }
  catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
  const photo = await prisma.spacePhoto.create({ data: rows[0], select: { id: true } });
  if (kind === "test") await prisma.pieceWork.update({ where: { id: work.id }, data: { testPhotoId: photo.id } });
  else {
    const tasks = await checkTasks(w, work.part.label, w.name || "Someone");
    await prisma.pieceWork.update({ where: { id: work.id }, data: { status: "checks", submittedAt: new Date(), submittedById: w.userId, submittedPhotoId: photo.id, checkTaskIds: JSON.stringify(tasks), notes: note ? [work.notes, `Submitted for checks: ${note}`].filter(Boolean).join("\n") : work.notes } });
  }
  return NextResponse.json(await piecesView(w, stageOfDepartment(work.department)!), { status: 201 });
}
