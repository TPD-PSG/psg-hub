// Copies of what the Hub sent out (19 Dec 2026): the list, newest first. ?ref=invoice:12 for one record's,
// ?kind= for one kind, ?q= searches who it went to and the subject. Finance staff see Finance's; admins all.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { KIND_LABELS, kindsFor } from "@/lib/sentDocuments";

const PAGE = 50;

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const sp = req.nextUrl.searchParams;
  const allowed = kindsFor(who.admin);
  const kind = sp.get("kind")?.trim() || null;
  if (kind && allowed && !allowed.includes(kind)) return NextResponse.json({ docs: [], more: false, kinds: [] });
  const ref = sp.get("ref")?.trim().replace(/,/g, "") || null;
  const q = sp.get("q")?.trim().slice(0, 100) || null;
  const before = Number(sp.get("before")) || null;
  const docs = await prisma.sentDocument.findMany({
    where: {
      ...(kind ? { kind } : allowed ? { kind: { in: allowed } } : {}),
      ...(ref ? { refs: { contains: `,${ref},` } } : {}),
      ...(q ? { OR: [{ sentTo: { contains: q } }, { cc: { contains: q } }, { subject: { contains: q } }] } : {}),
      ...(before ? { id: { lt: before } } : {}),
    },
    orderBy: { id: "desc" }, take: PAGE + 1,
    select: { id: true, kind: true, rebuilt: true, subject: true, sentTo: true, cc: true, fromAddr: true, byId: true, sentAt: true, attachments: { select: { id: true, name: true, size: true } } },
  });
  const ids = [...new Set(docs.map(d => d.byId).filter((x): x is number => !!x))];
  const names = new Map((ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : []).map(u => [u.id, u.name]));
  const kinds = Object.entries(KIND_LABELS).filter(([k]) => !allowed || allowed.includes(k)).map(([key, label]) => ({ key, label }));
  return NextResponse.json({
    docs: docs.slice(0, PAGE).map(d => ({ ...d, kindLabel: KIND_LABELS[d.kind] ?? d.kind, by: d.byId ? names.get(d.byId) ?? null : null })),
    more: docs.length > PAGE, kinds,
  });
}
