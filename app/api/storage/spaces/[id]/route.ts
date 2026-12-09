// Storage, stage 1 (9 Dec 2026): move, change, stack or take off, and remove a space (admins).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { allSpaces, inputError, storageAdmin } from "@/lib/storageServer";
import { clampPos, isContainer, KINDS, parseSpace, stackProblem } from "@/lib/storageCore";

export const dynamic = "force-dynamic";

const idOf = (s: string) => (/^\d+$/.test(s) ? Number(s) : null);

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageAdmin();
  if ("error" in v) return v.error;
  const id = idOf((await params).id);
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const all = await allSpaces();
  const me = all.find(s => s.id === id);
  if (!me) return NextResponse.json({ error: "That space has gone" }, { status: 404 });
  const top = all.find(s => s.stackedOnId === id);

  try {
    const f = parseSpace(body, false);
    const kind = f.kind ?? me.kind;
    if (f.kind && f.kind !== me.kind) {
      if (!isContainer(f.kind) && (me.stackedOnId || top)) return NextResponse.json({ error: "Take it out of its stack first" }, { status: 400 });
      if (top && f.kind === "container20" && top.kind === "container40") return NextResponse.json({ error: `${top.code} is a 40ft on top: a 20ft can't hold it` }, { status: 400 });
    }
    if (f.planned !== undefined && f.planned !== me.planned && (me.stackedOnId || top)) {
      return NextResponse.json({ error: "Take it out of its stack first" }, { status: 400 });
    }
    const data: Record<string, unknown> = { ...f };
    delete data.x; delete data.y;
    if (KINDS[kind as keyof typeof KINDS].inside) data.turned = false;
    if (f.outOfUse === false) data.outOfUseReason = null;

    // Stacking: on another container, or taken off (it stays where it was, just to one side)
    let stackOn: number | null | undefined;
    if (body.stackOn !== undefined) {
      stackOn = body.stackOn === null ? null : idOf(String(body.stackOn));
      if (body.stackOn !== null && !stackOn) return NextResponse.json({ error: "Choose a container to put it on" }, { status: 400 });
    }
    if (stackOn) {
      const bottom = all.find(s => s.id === stackOn);
      if (!bottom) return NextResponse.json({ error: "That container has gone" }, { status: 404 });
      const problem = stackProblem({ ...me, kind }, bottom, all);
      if (problem) return NextResponse.json({ error: problem }, { status: 400 });
      data.stackedOnId = bottom.id;
      Object.assign(data, { x: bottom.x, y: bottom.y, turned: bottom.turned });
    } else if (stackOn === null && me.stackedOnId) {
      data.stackedOnId = null;
      Object.assign(data, clampPos(me.x, me.y + 44, { kind, turned: me.turned }));
    } else if (f.x !== undefined || f.y !== undefined) {
      // A container on top moves with the one below it, so moving a top one moves the stack
      const base = me.stackedOnId ? all.find(s => s.id === me.stackedOnId)! : me;
      const pos = clampPos(f.x ?? me.x, f.y ?? me.y, { kind: base.kind, turned: (data.turned as boolean | undefined) ?? base.turned });
      const partner = me.stackedOnId ? base : top;
      await prisma.$transaction([
        prisma.storageSpace.update({ where: { id }, data: { ...data, ...pos } }),
        ...(partner ? [prisma.storageSpace.update({ where: { id: partner.id }, data: pos })] : []),
      ]);
      return NextResponse.json({ spaces: await allSpaces() });
    }
    // Turning a stack turns both
    const partner = me.stackedOnId ? all.find(s => s.id === me.stackedOnId) : top;
    const turnBoth = data.turned !== undefined && partner && stackOn === undefined;
    await prisma.$transaction([
      prisma.storageSpace.update({ where: { id }, data }),
      ...(turnBoth ? [prisma.storageSpace.update({ where: { id: partner!.id }, data: { turned: data.turned as boolean } })] : []),
    ]);
    return NextResponse.json({ spaces: await allSpaces() });
  } catch (e) { return inputError(e); }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageAdmin();
  if ("error" in v) return v.error;
  const id = idOf((await params).id);
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const me = await prisma.storageSpace.findUnique({ where: { id }, select: { code: true, onTop: { select: { code: true } } } });
  if (!me) return NextResponse.json({ error: "That space has gone" }, { status: 404 });
  if (me.onTop) return NextResponse.json({ error: `${me.onTop.code} is on top of it: take that off first` }, { status: 400 });
  // Stage 2: a space that has ever been on a booking stays (the booking's history needs it); mark it out of use instead
  const used = await prisma.storageBookingSpace.findFirst({ where: { spaceId: id }, select: { booking: { select: { number: true } } } });
  if (used) return NextResponse.json({ error: `${me.code} is on booking ${used.booking.number}, so it can't be removed. Mark it out of use instead.` }, { status: 409 });
  await prisma.storageSpace.delete({ where: { id } });
  return NextResponse.json({ spaces: await allSpaces() });
}
