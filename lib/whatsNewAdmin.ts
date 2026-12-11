// What's new (Dec 2026): shared by the Admin › What's new routes.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { AREAS, SUMMARY_MAX, isAccess, isArea, mondayOfUk } from "@/lib/whatsNewCore";
import { shotUrl } from "@/lib/whatsNew";

export async function adminOnly() {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin") return { error: NextResponse.json({ error: "Only admins look after What's new" }, { status: 403 }) };
  return { userId: Number(u.id) };
}

type Row = Awaited<ReturnType<typeof prisma.releaseNote.findMany>>[number];
export const adminNote = (n: Row) => ({ id: n.id, key: n.key, title: n.title, summary: n.summary, area: n.area, link: n.link, access: n.access, screenshotUrl: shotUrl(n.screenshot),
  highlight: n.highlight, published: n.published, shippedAt: n.shippedAt.toISOString(), week: mondayOfUk(n.shippedAt) });

/** Check and tidy a note from the form. Returns an error message, or the fields to save. */
export function noteFields(b: Record<string, unknown>, partial = false): { error: string } | { data: Record<string, unknown> } {
  const d: Record<string, unknown> = {};
  const text = (k: string, max: number) => (typeof b[k] === "string" ? (b[k] as string).trim().slice(0, max) : undefined);
  if (!partial || "title" in b) { const t = text("title", 120); if (!t) return { error: "Give it a title" }; d.title = t; }
  if (!partial || "summary" in b) { const s = text("summary", SUMMARY_MAX); if (!s) return { error: "Give it a summary" }; d.summary = s; }
  if (!partial || "area" in b) { if (!isArea(b.area)) return { error: "Pick an area" }; d.area = b.area; }
  if (!partial || "access" in b) d.access = isAccess(b.access) ? b.access : AREAS.find(a => a.key === (d.area ?? b.area))?.access ?? "everyone";
  if ("link" in b) { const l = text("link", 300) ?? ""; if (l && (!/^(\/|@workshop|@rentals)/.test(l) || /^\/[\/\\]/.test(l))) return { error: "The link must be a Hub page, starting with /" }; d.link = l || null; }
  if ("shippedAt" in b || !partial) { const t = b.shippedAt ? new Date(String(b.shippedAt)) : new Date(); if (isNaN(t.getTime())) return { error: "That date isn't right" }; d.shippedAt = t; }
  if ("published" in b) d.published = b.published === true;
  return { data: d };
}
