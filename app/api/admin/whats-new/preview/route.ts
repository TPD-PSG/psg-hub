// Admin › What's new: see a week's email as one person would get it (?week=YYYY-MM-DD&user=<id>,
// defaults: last week, yourself), and who would get which version.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { emailFor, weekNotes, syncReleaseNotes, viewerFor } from "@/lib/whatsNew";
import { adminOnly } from "@/lib/whatsNewAdmin";
import { nextEmailWeek, mondayOfUk, notesForViewer } from "@/lib/whatsNewCore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const a = await adminOnly();
  if ("error" in a) return a.error;
  await syncReleaseNotes().catch(() => 0);
  const q = new URL(req.url).searchParams;
  const week = /^\d{4}-\d{2}-\d{2}$/.test(q.get("week") ?? "") ? mondayOfUk(`${q.get("week")}T12:00:00Z`) : nextEmailWeek();
  const { rows, reach } = await weekNotes(week);
  if (q.get("format") === "people") {
    const people = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member", "freelancer"] } }, select: { id: true, name: true, role: true, permissions: true }, orderBy: { name: "asc" } });
    const out = [];
    for (const p of people) { const v = await viewerFor(p); out.push({ id: p.id, name: p.name, version: v.twsOnly ? "tws" : "psg", notes: notesForViewer(rows, v).length }); }
    return NextResponse.json({ week, notes: rows.length, people: out });
  }
  const uid = Number(q.get("user")) || a.userId;
  const u = await prisma.user.findUnique({ where: { id: uid }, select: { id: true, name: true, role: true, permissions: true } });
  if (!u) return NextResponse.json({ error: "Person not found" }, { status: 404 });
  // Shown as it goes out (the Monday after), with links to this Hub so the preview's pictures load
  const e = await emailFor(u, week, reach, rows, new Date(Date.parse(`${week}T08:00:00Z`) + 7 * 86_400_000), new URL(req.url).origin);
  const html = e?.html ?? `<p style="font-family:Arial,sans-serif;padding:24px">Nothing new for ${u.name.replace(/[<>&]/g, "")} in the week of ${week}, so they'd get no email.</p>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'", "X-Content-Type-Options": "nosniff" } });
}
