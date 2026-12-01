// A designer's access to the build's designer portal, by PSG staff: { action: "email" } sends
// them their private link; "new_link" replaces it (the old one stops working); "invite" gives
// them a Hub login (a designer login: every build they're the designer on).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { mailConfigured } from "@/lib/mail";
import { newInviteToken, inviteExpiry, sendInviteEmail } from "@/lib/invites";
import { jobForStaff, newPortalToken, tellDesigners, DESIGNER_ROLES } from "@/lib/sampleServer";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const c = /^\d+$/.test(id) ? await prisma.jobContact.findUnique({ where: { id: Number(id) }, select: { id: true, jobId: true, name: true, email: true, role: true } }) : null;
  if (!c || !DESIGNER_ROLES.includes(c.role)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const o = await jobForStaff(String(c.jobId));
  if ("error" in o) return o.error;
  if (!c.email) return NextResponse.json({ error: "Add their email to the contact first" }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  if (b.action === "new_link") {
    const t = await prisma.jobContact.update({ where: { id: c.id }, data: { portalToken: newPortalToken() }, select: { portalToken: true } });
    return NextResponse.json({ link: `/designer-link/${t.portalToken}` });
  }
  if (b.action === "email") {
    if (!mailConfigured()) return NextResponse.json({ error: "The Hub can't send email yet: copy the link and send it yourself" }, { status: 409 });
    const sent = await tellDesigners(c.jobId, "Here's your link to the build's designer portal, where you can look at samples and approve them.");
    return NextResponse.json({ emailed: sent > 0 });
  }
  if (b.action === "invite") {
    const email = c.email.toLowerCase();
    if (await prisma.user.count({ where: { email } })) return NextResponse.json({ error: "They already have a Hub login: they'll see this build under Designer portal" }, { status: 409 });
    await prisma.userInvite.updateMany({ where: { email, usedAt: null }, data: { expiresAt: new Date() } });
    const token = newInviteToken();
    await prisma.userInvite.create({ data: { token, email, name: c.name, role: "client", expiresAt: inviteExpiry() } });
    let emailed = false;
    if (mailConfigured()) { try { await sendInviteEmail(c.name, email, token); emailed = true; } catch (e) { console.error("[designer invite]", e instanceof Error ? e.message : e); } }
    return NextResponse.json({ link: `/invite/${token}`, emailed });
  }
  return NextResponse.json({ error: "Email, new link or invite" }, { status: 400 });
}
