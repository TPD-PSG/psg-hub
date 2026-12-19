// Emailing a production schedule (PSG staff only). GET: who it can go to (the show's crew, contacts
// and PSG team, ticked if they had the last one) and the version it will go out as. POST { pdf,
// version, to: keys, extra: emails, message }: the whole-schedule PDF the page just made. Sent
// again after a change, it goes out as the next version.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireRecordAccess } from "@/lib/access";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { readJson } from "@/lib/scheduleGrid";

const sending = new Set<number>();
const RESEND_GAP_MS = 60_000; // a double click doesn't email everyone twice
const MAX_PDF = 12 * 1024 * 1024; // base64 characters
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Person = { key: string; name: string; group: string; email: string | null };

async function staff(id: string) {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; name?: string | null } | undefined;
  if (!u || (u.role !== "admin" && u.role !== "member")) return { error: NextResponse.json({ error: "Only PSG staff can email production schedules" }, { status: 403 }) };
  const rec = await requireRecordAccess("productionSchedule", id);
  if ("error" in rec) return { error: rec.error };
  return { name: u.name ?? null };
}

/** Everyone on the show it could go to, by key, with their email (kept on the server). */
async function people(productionId: number): Promise<Person[]> {
  const [crew, contacts, team] = await Promise.all([
    prisma.productionCrew.findMany({ where: { productionId }, select: { role: true, crew: { select: { id: true, name: true, discipline: true, email: true } } }, orderBy: { crew: { name: "asc" } } }),
    prisma.productionContact.findMany({ where: { productionId }, select: { id: true, name: true, company: true, role: true, email: true }, orderBy: [{ section: "asc" }, { sortOrder: "asc" }] }),
    prisma.productionTeam.findMany({ where: { productionId, user: { deactivatedAt: null } }, select: { user: { select: { id: true, name: true, email: true } } } }),
  ]);
  const out: Person[] = [];
  const clean = (e: string | null | undefined) => (e && EMAIL.test(e.trim()) ? e.trim().toLowerCase() : null);
  for (const t of team) out.push({ key: `user:${t.user.id}`, name: t.user.name, group: "PSG team", email: clean(t.user.email) });
  const seenCrew = new Set<number>();
  for (const c of crew) {
    if (seenCrew.has(c.crew.id)) continue;
    seenCrew.add(c.crew.id);
    out.push({ key: `crew:${c.crew.id}`, name: `${c.crew.name}${c.role || c.crew.discipline ? ` (${c.role || c.crew.discipline})` : ""}`, group: "Crew", email: clean(c.crew.email) });
  }
  for (const c of contacts) out.push({ key: `contact:${c.id}`, name: `${c.name}${c.company || c.role ? ` (${[c.role, c.company].filter(Boolean).join(", ")})` : ""}`, group: "Contacts", email: clean(c.email) });
  return out;
}

async function load(id: number) {
  return prisma.productionSchedule.findUnique({
    where: { id },
    select: { id: true, name: true, venue: true, version: true, sentAt: true, changedAt: true, productionId: true, production: { select: { name: true } }, sends: { orderBy: { sentAt: "desc" }, take: 1, select: { sentAt: true, recipients: true } } },
  });
}
const nextVersion = (s: { version: number; sentAt: Date | null; changedAt: Date | null }) => (s.sentAt && s.changedAt && s.changedAt > s.sentAt ? s.version + 1 : s.version);

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const st = await staff(id);
  if ("error" in st) return st.error;
  const s = await load(Number(id));
  if (!s) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const lastTo = new Set(readJson<{ email: string }[]>(s.sends[0]?.recipients, []).map(r => r.email));
  const list = await people(s.productionId);
  const known = new Set(list.map(p => p.email).filter(Boolean));
  return NextResponse.json({
    version: nextVersion(s), mailReady: mailConfigured(),
    people: list.map(p => ({ key: p.key, name: p.name, group: p.group, hasEmail: !!p.email, ticked: !!p.email && lastTo.has(p.email) })),
    // Addresses typed in last time, so they can be ticked again
    extra: [...lastTo].filter(e => !known.has(e)),
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const st = await staff(id);
  if ("error" in st) return st.error;
  const body = await req.json().catch(() => ({}));
  const pdf = typeof body.pdf === "string" ? body.pdf.replace(/^data:application\/pdf;[^,]*,/, "") : "";
  if (!pdf || pdf.length > MAX_PDF || !/^[A-Za-z0-9+/]+=*$/.test(pdf) || !Buffer.from(pdf.slice(0, 16), "base64").toString("latin1").startsWith("%PDF")) {
    return NextResponse.json({ error: "The schedule PDF didn't come through. Try again." }, { status: 400 });
  }
  const s = await load(Number(id));
  if (!s) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const version = nextVersion(s);
  if (Number(body.version) !== version) return NextResponse.json({ error: "The schedule changed while you were sending it. Try again." }, { status: 409 });

  const list = await people(s.productionId);
  const keys = new Set(Array.isArray(body.to) ? body.to.map(String) : []);
  const to: { name: string; email: string }[] = [];
  const seen = new Set<string>();
  for (const p of list) if (keys.has(p.key) && p.email && !seen.has(p.email)) { seen.add(p.email); to.push({ name: p.name.replace(/ \(.*\)$/, ""), email: p.email }); }
  const bad: string[] = [];
  for (const raw of Array.isArray(body.extra) ? body.extra.slice(0, 50) : []) {
    const e = String(raw).trim().toLowerCase();
    if (!e) continue;
    if (!EMAIL.test(e)) { bad.push(e); continue; }
    if (!seen.has(e)) { seen.add(e); to.push({ name: "", email: e }); }
  }
  if (bad.length) return NextResponse.json({ error: `These don't look like email addresses: ${bad.join(", ")}` }, { status: 400 });
  if (!to.length) return NextResponse.json({ error: "Pick at least one person with an email address" }, { status: 400 });
  if (!mailConfigured()) return NextResponse.json({ error: "Email isn't set up on this Hub, so the schedule can't be sent. Download the PDF instead." }, { status: 503 });
  if (sending.has(s.id) || (s.sends[0] && Date.now() - s.sends[0].sentAt.getTime() < RESEND_GAP_MS)) return NextResponse.json({ error: "This schedule has just been sent. Wait a minute before sending it again." }, { status: 409 });

  sending.add(s.id);
  try {
    const what = `${s.production.name} · ${s.name}`;
    const subject = `Production schedule V${version}: ${what}`;
    const filename = `production-schedule-${s.production.name}-${s.name}-v${version}.pdf`.replace(/[^A-Za-z0-9.-]+/g, "-").replace(/-+/g, "-").toLowerCase();
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "";
    const changed = version > 1 && !!s.sentAt;
    const failed: { name: string; email: string; error: string }[] = [];
    for (const r of to) {
      const html = `<p>Hi${r.name ? ` ${esc(r.name.split(" ")[0])}` : ""},</p>
<p>${changed ? "<strong>The production schedule has been updated.</strong> " : ""}Here's version ${version} of the production schedule for <strong>${esc(what)}</strong>${s.venue ? ` at ${esc(s.venue)}` : ""}.</p>
${message ? `<p>${esc(message).replace(/\n/g, "<br>")}</p>` : ""}<p>The full schedule is attached.</p><p>Production Solutions Group</p>`;
      try {
        await sendEmail({ keep: { kind: "schedule" }, to: r.email, subject, html, attachments: [{ name: filename, contentType: "application/pdf", base64: pdf }] });
      } catch (e) {
        failed.push({ name: r.name || r.email, email: r.email, error: e instanceof Error ? e.message.slice(0, 200) : String(e) });
      }
    }
    const sent = to.filter(r => !failed.some(f => f.email === r.email));
    await prisma.productionScheduleSend.create({ data: { scheduleId: s.id, version, sentByName: st.name, recipients: JSON.stringify(sent), failed: failed.length ? JSON.stringify(failed) : null } });
    if (sent.length) await prisma.productionSchedule.update({ where: { id: s.id }, data: { sentAt: new Date(), version } });
    return NextResponse.json({ sent: sent.length, failed: failed.map(f => ({ name: f.name, email: f.email })), version }, { status: sent.length ? 200 : 502 });
  } finally {
    sending.delete(s.id);
  }
}
