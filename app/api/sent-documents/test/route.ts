// "Email me a test" (19 Dec 2026, Toby: prove copies are kept on the live Hub): an admin emails themself a
// one-page PDF through the normal sending path, and it's kept like any other (kind "test").
import { NextResponse } from "next/server";
import { jsPDF } from "jspdf";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { mailConfigured, sendEmail } from "@/lib/mail";

export async function POST() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  if (!who.admin) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { email: true, name: true } });
  if (!me?.email) return NextResponse.json({ error: "Your login has no email address" }, { status: 400 });
  if (!mailConfigured()) return NextResponse.json({ error: "Email isn't set up here" }, { status: 400 });
  const when = new Date().toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "long", timeStyle: "short" });
  const doc = new jsPDF();
  doc.setFontSize(18); doc.text("PSG Hub: test document", 20, 30);
  doc.setFontSize(11); doc.text(`Sent ${when} to check the Hub keeps a copy of what it sends.`, 20, 42);
  const base64 = Buffer.from(doc.output("arraybuffer")).toString("base64");
  try {
    await sendEmail({
      to: me.email, subject: `Test: a copy of this should appear in Sent documents (${when})`,
      html: `<p style="font-family:Arial,sans-serif">Hello${me.name ? ` ${me.name.split(/\s+/)[0]}` : ""},</p><p style="font-family:Arial,sans-serif">This test was sent from Finance › Reports &amp; Sage › Sent documents. A copy of it, with the PDF attached here, should now be listed there.</p>`,
      attachments: [{ name: "PSG Hub test document.pdf", contentType: "application/pdf", base64 }],
      keep: { kind: "test", byId: who.userId },
    });
  } catch (e) {
    return NextResponse.json({ error: `It didn't send: ${e instanceof Error ? e.message.slice(0, 200) : "email failed"}` }, { status: 502 });
  }
  return NextResponse.json({ to: me.email }, { status: 201 });
}
