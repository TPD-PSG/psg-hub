// Remittance emails with a PDF remittance advice attached (18 Dec 2026), in Finance's new PSG or TWS signature.
// Used by Finance's Send button and by the Hub itself: at 9am London on a run's pay day, once its Wise file has
// been made (Wise pays a run scheduled on the Wednesday at about 4am on the Friday), the Hub marks the run paid
// and sends each supplier their remittance, unless Finance held them (a Wise payment failed).
import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/mail";
import { textToHtml } from "@/lib/moneyOwed";
import { loadFile, saveFile } from "@/lib/storage";
import { invoiceEmailHtml } from "@/lib/invoiceEmail";
import { signatureFor } from "@/lib/financeSignature";
import { invoiceSettings } from "@/lib/salesInvoices";
import { buildRemittancePDF, remittanceFileName, type RemittancePdfData } from "@/lib/remittancePdf";
import { loadRun, markPaid } from "@/lib/paymentRuns";
import { londonDate } from "@/lib/paymentRunCore";
import type { LogoAsset } from "@/lib/exports";
import { bankRefs } from "@/lib/wiseCsv";

type Run = NonNullable<Awaited<ReturnType<typeof loadRun>>>;
type Group = Run["groups"][number];

/** Remittances go by themselves from 9am London on the pay day. */
export const REMIT_HOUR = 9;
/** Runs paying before this day never send by themselves (Toby, 18 Dec 2026: from today's run on). */
export const AUTO_FROM = "2026-12-18";

const png = (buf: Buffer | null): LogoAsset => (buf && buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47
  ? { dataUrl: `data:image/png;base64,${buf.toString("base64")}`, w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null);
let fontCache: { regular: string; bold: string } | null = null;
async function fonts() {
  if (!fontCache) {
    const f = (n: string) => readFile(path.join(process.cwd(), "public", "fonts", n)).then(b => b.toString("base64"));
    fontCache = { regular: await f("DejaVuSans.ttf"), bold: await f("DejaVuSans-Bold.ttf") };
  }
  return fontCache;
}

/** What the PDF needs about the paying company: its logo and letterhead. */
async function payer(entityId: number | null) {
  const e = entityId ? await prisma.entity.findUnique({
    where: { id: entityId },
    select: { name: true, shortName: true, address: true, logoKey: true, logoData: true, logoMime: true, companyProfile: { select: { legalName: true, companyNumber: true, vatNumber: true, registeredAddress: true, email: true, phone: true } } },
  }) : null;
  const from = (await invoiceSettings()).from;
  const sig = await signatureFor(entityId);
  const tws = sig.brand === "tws";
  // TWS: always the colour logo from the new email signature (18 Dec 2026, Toby: not the black-and-white print one)
  let logo: LogoAsset = tws ? png(await readFile(path.join(process.cwd(), "public", "email", "sig-tws-logo.png")).catch(() => null)) : null;
  if (!logo && e?.logoMime === "image/png") logo = png(await loadFile(e.logoKey, e.logoData).catch(() => null));
  if (!logo) logo = png(await readFile(path.join(process.cwd(), "public", tws ? "tws-logo-print.png" : "psg-logo.png")).catch(() => null));
  const p = e?.companyProfile;
  return {
    sig, logo,
    from: tws
      // TWS's own details from its company profile; until they're typed in, its name and address as the Hub's
      // recruitment emails give them (company number and VAT number only from the profile: never guessed)
      ? { name: p?.legalName || "The Workshop Stoke Limited", shortName: e?.shortName ?? "TWS", address: e?.address || p?.registeredAddress || "Unit 2\nCockshute Industrial Estate\nStoke on Trent\nST4 7AW", companyNumber: p?.companyNumber ?? null, vatNumber: p?.vatNumber ?? null, email: "twsfinance@workshop-stoke.co.uk", phone: p?.phone || from.phone }
      : { name: p?.legalName || from.name, shortName: e?.shortName ?? "PSG", address: from.address, companyNumber: p?.companyNumber || from.companyNumber || "15942797", vatNumber: from.vatNumber, email: process.env.FINANCE_INVOICES_MAILBOX?.trim() || from.email, phone: from.phone },
  };
}

// Remittance numbers (18 Dec 2026, Toby: not from 1, "a random number in the hundreds" for each company)
const RA_START: Record<string, number> = { PSG: 437, TWS: 286 };
/** "RA-PSG-0437": the supplier's number on this run if it has gone before, else the company's next one. */
export async function remittanceNo(run: { id: number; code: string | null }, groupKey: string) {
  const had = await prisma.remittanceCopy.findFirst({ where: { runId: run.id, groupKey, number: { not: null } }, select: { number: true } });
  if (had?.number) return had.number;
  const co = (run.code ?? "PSG").split(/\s+/)[0].toUpperCase().replace(/[^A-Z0-9]/g, "") || "PSG";
  const pre = `RA-${co}-`;
  const rows = await prisma.remittanceCopy.findMany({ where: { number: { startsWith: pre } }, select: { number: true } });
  const max = rows.reduce((m, r) => Math.max(m, Number((r.number ?? "").slice(pre.length)) || 0), 0);
  return pre + String(max ? max + 1 : RA_START[co] ?? 101).padStart(4, "0");
}
/** The number goes in the subject too, if Finance haven't put it there */
const withNo = (subject: string, no: string) =>
  subject.includes(no) ? subject : /Remittance advice from /.test(subject) ? subject.replace("Remittance advice from ", `Remittance advice ${no} from `) : `${subject} (${no})`;

/** The remittance PDF for one supplier on a run. */
async function remittancePdf(run: Run, g: Group, no: string | null) {
  const who = await payer(run.entity?.id ?? null);
  const invs = await prisma.companyInvoice.findMany({ where: { id: { in: g.lines.map(l => l.invoiceId) } }, select: { id: true, description: true, netAmount: true, vatAmount: true, supplier: { select: { address: true, accountRef: true } } } });
  const inv = (id: number) => invs.find(i => i.id === id);
  const sup = invs.find(i => i.supplier)?.supplier ?? null;
  const refs = bankRefs(g.lines.map(l => ({ reference: l.reference, amount: l.amount })), run.code ?? run.number);
  const d: RemittancePdfData = {
    runRef: run.code, number: no, bankRefs: [...new Set(refs)], payOn: new Date(run.payOn).toISOString().slice(0, 10),
    supplier: { name: g.party, address: sup?.address ?? null, accountRef: sup?.accountRef ?? null },
    from: who.from,
    paidTo: g.bank ? { accountName: g.bank.accountName, sortCode: g.bank.sortCode, masked: g.bank.masked } : null,
    lines: g.lines.map(l => ({ date: l.issueDate ? new Date(l.issueDate).toISOString().slice(0, 10) : null, reference: l.reference, bankRef: refs[g.lines.indexOf(l)], details: inv(l.invoiceId)?.description ?? null, invoiceTotal: Math.round(((inv(l.invoiceId)?.netAmount ?? 0) + (inv(l.invoiceId)?.vatAmount ?? 0)) * 100) / 100, paid: l.amount })),
  };
  const pdf = buildRemittancePDF(d, who.logo, await fonts());
  return { who, attachments: [{ name: remittanceFileName(d), contentType: "application/pdf", base64: Buffer.from(pdf.output("arraybuffer")).toString("base64") }] };
}

/** Sends one supplier's remittance (PDF attached) and marks it sent. Throws if the email can't go. */
export async function sendRemittance(run: Run, g: Group, to: string[], subject: string, body: string, replyTo?: string | null, test = false, byId: number | null = null) {
  const no = await remittanceNo(run, g.key); // a test shows the number the real one would get, without using it
  subject = withNo(subject, no);
  const { who, attachments } = await remittancePdf(run, g, no);
  const finance = who.sig.brand === "tws" ? "twsfinance@workshop-stoke.co.uk" : process.env.FINANCE_INVOICES_MAILBOX?.trim() || null;
  const html = invoiceEmailHtml(textToHtml(body), finance, who.sig.brand, who.sig.legal);
  const mailbox = process.env.FINANCE_INVOICES_MAILBOX?.trim();
  for (const addr of to) {
    const mail = { to: addr, subject, html, attachments, fromName: `${run.company} accounts`, keep: test ? (false as const) : { kind: "remittance", refs: [`payrun:${run.id}`], byId } };
    if (mailbox) {
      try { await sendEmail({ ...mail, from: mailbox, ...(finance && finance !== mailbox ? { replyTo: finance } : {}) }); }
      catch { await sendEmail({ ...mail, replyTo: finance ?? mailbox }); }
    } else {
      await sendEmail({ ...mail, replyTo: replyTo ?? finance ?? undefined });
    }
  }
  if (test) return; // a test to a member of staff (18 Dec 2026): the supplier's remittance still counts as not sent
  // Keep a copy of what went (Toby, 18 Dec 2026): the PDF, who to, the subject and message
  try {
    const name = attachments[0].name;
    const saved = await saveFile("remittances", name, Buffer.from(attachments[0].base64, "base64"), "application/pdf");
    await prisma.remittanceCopy.create({ data: { runId: run.id, groupKey: g.key, party: g.party.slice(0, 200), number: no, sentTo: to.join(", ").slice(0, 500), subject: subject.slice(0, 300), body: body.slice(0, 10000), fileName: name, fileKey: saved.key, fileData: saved.base64, auto: !byId && !replyTo, sentById: byId } });
  } catch (e) { console.error("[remittances] copy not kept", e instanceof Error ? e.message : e); }
  await prisma.paymentRunItem.updateMany({ where: { runId: run.id, invoiceId: { in: g.lines.map(l => l.invoiceId) } }, data: { remittanceSentAt: new Date(), remittanceTo: to.join(", ").slice(0, 500) } });
}

/** Is it time for this run's remittances to go by themselves? */
export function remitDue(r: { payOn: Date; status: string; approvedAt: Date | null; wiseAt: Date | null; remitDoneAt: Date | null; remitHeldAt: Date | null }, now: Date) {
  const payDay = new Date(r.payOn).toISOString().slice(0, 10);
  if (r.remitDoneAt || r.remitHeldAt || payDay < AUTO_FROM) return false;
  if (!(r.status === "paid" || (r.status === "draft" && r.approvedAt && r.wiseAt))) return false;
  const today = londonDate(now);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/London" }).format(now));
  return payDay < today || (payDay === today && hour >= REMIT_HOUR);
}

/** Straight after the Wise file is made or a run is marked paid (Toby, 18 Dec 2026: "should send straight away"):
 *  if it's already due, it goes now rather than at the next hourly check. Never holds up the reply. */
export function sendDueNow() {
  setTimeout(() => { sendDueRemittances().catch(e => console.error("[remittances] send now", e instanceof Error ? e.message : e)); }, 2000);
}

/** Remittances sent before copies were kept (18 Dec 2026, Toby: "do we have a copy of the ones that went out
 *  today"): made again from the run, without a number (they went without one), and marked as rebuilt. */
export async function keepMissedCopies() {
  const runs = await prisma.paymentRun.findMany({
    where: { status: "paid", payOn: { gte: new Date(`${AUTO_FROM}T00:00:00Z`) }, items: { some: { remittanceSentAt: { not: null } } } },
    select: { id: true, remittanceCopies: { select: { groupKey: true } } },
  });
  let kept = 0;
  for (const r of runs) {
    const run = await loadRun(r.id);
    if (!run) continue;
    for (const g of run.groups.filter(x => x.remittance.sentAt && !r.remittanceCopies.some(c => c.groupKey === x.key))) {
      try {
        const { attachments } = await remittancePdf(run, g, null);
        const saved = await saveFile("remittances", attachments[0].name, Buffer.from(attachments[0].base64, "base64"), "application/pdf");
        await prisma.remittanceCopy.create({ data: { runId: run.id, groupKey: g.key, party: g.party.slice(0, 200), sentTo: (g.remittance.sentTo ?? "").slice(0, 500), subject: g.remittance.subject.slice(0, 300), body: g.remittance.body.slice(0, 10000), fileName: attachments[0].name, fileKey: saved.key, fileData: saved.base64, rebuilt: true, sentAt: new Date(g.remittance.sentAt!) } });
        kept++;
      } catch (e) { console.error("[remittances] rebuilt copy", e instanceof Error ? e.message : e); }
    }
  }
  return kept;
}

/** The hourly job: marks Wise-scheduled runs paid on their pay day and sends their remittances. */
export async function sendDueRemittances(now = new Date()) {
  await keepMissedCopies().catch(e => console.error("[remittances] rebuilt copies", e instanceof Error ? e.message : e));
  const out = { runs: 0, sent: 0, noEmail: 0, failed: 0 };
  const runs = await prisma.paymentRun.findMany({
    where: { remitDoneAt: null, remitHeldAt: null, payOn: { lte: now }, status: { in: ["draft", "paid"] } },
    select: { id: true, payOn: true, status: true, approvedAt: true, wiseAt: true, wiseById: true, approvedById: true, remitDoneAt: true, remitHeldAt: true },
  });
  for (const r of runs.filter(x => remitDue(x, now))) {
    // claim it first, so two servers (or two hours) never send twice
    const claimed = await prisma.paymentRun.updateMany({ where: { id: r.id, remitDoneAt: null, remitHeldAt: null }, data: { remitDoneAt: now } });
    if (!claimed.count) continue;
    out.runs++;
    if (r.status === "draft") {
      const paid = await markPaid(r.id, (r.wiseById ?? r.approvedById)!);
      if ("error" in paid) { await prisma.paymentRun.update({ where: { id: r.id }, data: { remitDoneAt: null } }); await tellFinance(r.id, [], [], [`couldn't mark it paid: ${paid.error}`]); continue; }
    }
    const run = await loadRun(r.id);
    if (!run) continue;
    const sent: string[] = [], none: string[] = [], failed: string[] = [];
    for (const g of run.groups.filter(x => !x.remittance.sentAt)) {
      const to = (g.email ?? "").split(/[,;]/).map(s => s.trim()).filter(s => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)).slice(0, 3);
      if (!to.length) { none.push(g.party); continue; }
      try { await sendRemittance(run, g, to, g.remittance.subject, g.remittance.body); sent.push(g.party); }
      catch (e) { failed.push(`${g.party} (${e instanceof Error ? e.message.slice(0, 120) : "email failed"})`); }
    }
    out.sent += sent.length; out.noEmail += none.length; out.failed += failed.length;
    await tellFinance(r.id, sent, none, failed);
  }
  return out;
}

/** Tells Finance what went, and who still needs their remittance sending by hand. */
async function tellFinance(runId: number, sent: string[], none: string[], failed: string[]) {
  const run = await prisma.paymentRun.findUnique({ where: { id: runId }, select: { code: true, number: true } });
  const { financePeople } = await import("@/lib/purchaseApproval");
  const { notify } = await import("@/lib/clientPortal");
  const name = run?.code ?? String(run?.number ?? runId);
  const parts = [
    sent.length ? `Sent to ${sent.length} supplier${sent.length === 1 ? "" : "s"}.` : "",
    none.length ? `No email address for ${none.join(", ")}: add one on their supplier record, then send theirs from the run.` : "",
    failed.length ? `Didn't go: ${failed.join("; ")}. Send these from the run.` : "",
  ].filter(Boolean);
  await notify(await financePeople(), {
    title: `Payment run ${name}: remittances${none.length || failed.length ? " · some to send by hand" : " sent"}`,
    body: parts.join(" ") || "Nothing to send.", link: "/finance?tab=payruns", kind: "invoice_approval",
  }).catch(() => {});
}
