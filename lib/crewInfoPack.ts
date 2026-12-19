// Replacing TeamTrack, stage 2d (7 Dec 2026): a crew booking's info pack on the server. The pack's
// data (lib/crewInfoPackCore.ts) for the booking page and for someone's private link; the PDF is made
// in the browser (lib/crewInfoPackPdf.ts) like the Hub's other PDFs, and sending it emails that PDF
// to each booked person with their link, moves them to Sheet sent and logs it.
import { prisma } from "@/lib/prisma";
import { sendEmail, mailConfigured } from "@/lib/mail";
import { notify } from "@/lib/clientPortal";
import { readPlan } from "@/lib/crewPlanCore";
import { FILLS, chiefRole, readIds } from "@/lib/crewPickCore";
import { PICK_INCLUDE, pickName } from "@/lib/crewPicks";
import { infoPack, inPack, packFileName, type InfoPack } from "@/lib/crewInfoPackCore";

const ORIGIN = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The info pack for a booking, from its id. */
export async function packFor(planId: number): Promise<InfoPack | null> {
  const p = await prisma.crewPlan.findUnique({
    where: { id: planId },
    include: {
      venue: { select: { name: true, address: true, city: true, postcode: true } },
      pm: { select: { name: true, mobile: true } },
      entity: { select: { name: true, phone: true } },
      production: { select: { job: { select: { number: true } } } },
      hire: { select: { number: true } }, job: { select: { number: true } },
      picks: { where: { status: { in: FILLS } }, include: PICK_INCLUDE },
    },
  });
  if (!p || p.isTemplate) return null;
  const content = readPlan(p.content);
  const chief = chiefRole(content);
  const chiefPick = chief ? p.picks.find(k => k.roleId === chief.id && inPack(k.status)) ?? null : null;
  const v = p.venue;
  return infoPack({
    name: p.name, number: p.hire?.number ?? p.job?.number ?? p.production?.job?.number ?? p.number ?? null, status: p.status,
    company: p.entity?.name ?? "Production Solutions Group", companyPhone: p.entity?.phone ?? null,
    where: v ? [v.name, v.address, v.city, v.postcode].filter(Boolean).join(", ") : p.venueText,
    pm: p.pm ? { name: p.pm.name ?? "The PM", phone: p.pm.mobile ?? null } : null,
    chief: chiefPick ? { name: pickName(chiefPick), phone: chiefPick.crew?.phone ?? null } : null,
    wear: p.wear, notes: p.notes, content,
    picks: p.picks.map(k => ({ name: pickName(k), roleId: k.roleId, dayIds: readIds(k.dayIds), status: k.status, hotel: k.hotel, hotelNote: k.hotelNote })),
  });
}

/**
 * Send the info pack to some of the booking's people: booked people only (others skipped by name).
 * Each gets an email with the PDF and their link (unless they're staff), a notification on their Hub
 * login, and moves from Confirmed to Sheet sent (later statuses stay). Logged in the sent log.
 */
export async function sendPack(plan: { id: number; name: string }, pickIds: number[], pdfBase64: string, pack: InfoPack, byId: number | null) {
  const picks = await prisma.crewPlanPick.findMany({ where: { id: { in: pickIds }, planId: plan.id }, include: PICK_INCLUDE });
  const sent: { id: number; channel: string }[] = [], skipped: string[] = [];
  const subject = `Crew info pack: ${plan.name}${pack.dates !== "Dates to follow" ? `, ${pack.dates}` : ""}`;
  const attachments = [{ name: packFileName(pack), contentType: "application/pdf", base64: pdfBase64 }];
  for (const k of picks) {
    const name = pickName(k);
    if (!inPack(k.status)) { skipped.push(name); continue; }
    const link = `${ORIGIN()}/crew-booking/${k.token}`;
    const email = k.crew?.email ?? null;
    let emailed = false;
    if (email && mailConfigured() && !k.userId) {
      const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px">
        <p>Hi ${esc(name.split(/\s+/)[0])},</p>
        <p>Here's the info pack for ${esc(plan.name)}: where to go, the schedule, who's on it${pack.hotels.length ? ", hotels" : ""} and what to bring. It's attached as a PDF and always up to date on your link.</p>
        <p><a href="${link}" style="display:inline-block;background:#1a1d21;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">Open your booking</a></p>
        <p style="color:#5f626a;font-size:12px">${esc(pack.company)}. This link is just for you.</p></div>`;
      try { await sendEmail({ keep: { kind: "crew-pack" }, to: email, subject, html, attachments }); emailed = true; } catch (e) { console.error("[crew info pack] email", e instanceof Error ? e.message : e); }
    }
    const loginId = k.userId ?? k.crew?.userId ?? null;
    if (loginId) await notify([loginId], { title: subject, body: null, link: `/crew-booking/${k.token}`, kind: "crew_booking" }).catch(() => null);
    const channel = emailed && loginId ? "email+hub" : emailed ? "email" : loginId ? "hub" : "none";
    if (k.status === "confirmed") await prisma.crewPlanPick.update({ where: { id: k.id }, data: { status: "sheet_sent" } });
    await prisma.crewPlanMessage.create({ data: { planId: plan.id, pickId: k.id, kind: "sheet", channel, toText: emailed ? `${name} <${email}>` : name, subject, byId } });
    sent.push({ id: k.id, channel });
  }
  return { sent, skipped };
}
