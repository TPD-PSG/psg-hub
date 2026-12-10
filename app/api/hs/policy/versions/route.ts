// Group H&S stage 2: start the next version of the policy (a draft copied from the latest), or (admins)
// add an earlier version that was written outside the Hub, as its own file.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { hsAccess, newPolicyToken } from "@/lib/hsPolicy";
import { reviewDate } from "@/lib/hsPolicyCore";
import { hsStaff } from "../../staff";

const MAX_FILE = 15 * 1024 * 1024;
const OK_MIME = ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/msword"];

export async function POST(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const access = await hsAccess(me.userId, me.role);
  const ct = req.headers.get("content-type") ?? "";

  // An earlier version, from its file (admins: it goes on record as issued and signed)
  if (ct.startsWith("multipart/form-data")) {
    if (!access.admin) return NextResponse.json({ error: "Only admins add an issued version" }, { status: 403 });
    const form = await req.formData();
    const file = form.get("file"), issued = new Date(String(form.get("issuedAt") ?? ""));
    const number = Number(form.get("number"));
    if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Attach the policy document" }, { status: 400 });
    if (file.size > MAX_FILE || !OK_MIME.includes(file.type)) return NextResponse.json({ error: "A PDF or Word file, up to 15 MB" }, { status: 400 });
    if (!Number.isInteger(number) || number < 1 || number > 99) return NextResponse.json({ error: "Which version number is it?" }, { status: 400 });
    if (Number.isNaN(issued.getTime())) return NextResponse.json({ error: "When was it issued?" }, { status: 400 });
    if (await prisma.hsPolicyVersion.findUnique({ where: { number } })) return NextResponse.json({ error: `There's already a version ${number}` }, { status: 409 });
    const due = form.get("reviewDue") ? new Date(String(form.get("reviewDue"))) : reviewDate(issued);
    const saved = await saveFile("hs-policy", file.name, Buffer.from(await file.arrayBuffer()), file.type);
    const newest = await prisma.hsPolicyVersion.findFirst({ where: { status: { in: ["issued", "superseded"] } }, orderBy: { number: "desc" }, select: { number: true } });
    const isCurrent = !newest || newest.number < number;
    const v = await prisma.$transaction(async tx => {
      if (isCurrent) await tx.hsPolicyVersion.updateMany({ where: { status: "issued" }, data: { status: "superseded" } });
      return tx.hsPolicyVersion.create({ data: {
        number, status: isCurrent ? "issued" : "superseded", issuedAt: issued, reviewDue: Number.isNaN(due.getTime()) ? reviewDate(issued) : due,
        signedName: String(form.get("signedName") ?? "").trim().slice(0, 120) || null, signedRole: String(form.get("signedRole") ?? "").trim().slice(0, 120) || null,
        fileName: file.name.slice(0, 200), fileMime: file.type, fileKey: saved.key, fileData: saved.base64, publicToken: newPolicyToken(), createdById: me.userId,
      } });
    });
    return NextResponse.json({ id: v.id }, { status: 201 });
  }

  // The next version, to write and review
  if (!access.groupLead) return NextResponse.json({ error: "Only admins and the H&S leads start a new version" }, { status: 403 });
  if (await prisma.hsPolicyVersion.findFirst({ where: { status: "draft" }, select: { id: true } })) return NextResponse.json({ error: "There's already a version being written" }, { status: 409 });
  const latest = await prisma.hsPolicyVersion.findFirst({ orderBy: { number: "desc" }, select: { number: true, statement: true, generalPolicy: true, arrangementsText: true } });
  const v = await prisma.hsPolicyVersion.create({ data: {
    number: (latest?.number ?? 0) + 1, status: "draft", statement: latest?.statement ?? null, generalPolicy: latest?.generalPolicy ?? null, arrangementsText: latest?.arrangementsText ?? null,
    publicToken: newPolicyToken(), createdById: me.userId,
  } });
  return NextResponse.json({ id: v.id, number: v.number }, { status: 201 });
}
