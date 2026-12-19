// CDM appointment letters (13 Dec 2026): one set per show's H&S pack, covering all its venues. Drafted
// from the template for its kind, edited while a draft, sent to the other party to sign on a link (no
// login), then countersigned by a PSG director. The signed PDF is emailed to them when both have signed.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { messageHtml } from "@/lib/hsPackMail";
import { venueOptions } from "@/lib/hsCpp";
import {
  CDM_KIND_SHORT, DEFAULT_TEMPLATES, cdmTitle, clientAppoints, fillTemplate, isCdmKind, letterDate, letterProblems, periodText, unknownFields, type CdmKind,
} from "@/lib/hsCdmCore";
import { buildCdmPdf, type CdmPdfLetter } from "@/lib/hsCdmPdf";

const hubUrl = (p: string) => `${(process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? "https://hub.production-solutions.group").replace(/\/+$/, "")}${p}`;
type Err = { error: string; status: number };
const err = (error: string, status = 400): Err => ({ error, status });
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : null);
const okEmail = (v: string) => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(v);
export const okPng = (v: unknown): v is string => typeof v === "string" && v.startsWith("data:image/png;base64,") && v.length > 200 && v.length < 400_000;

// ── Templates ────────────────────────────────────────────────────────────────────────────────

export async function templates(): Promise<Record<CdmKind, { body: string; custom: boolean; updatedAt: string | null }>> {
  const rows = await prisma.hsCdmTemplate.findMany();
  const out = {} as Record<CdmKind, { body: string; custom: boolean; updatedAt: string | null }>;
  for (const k of Object.keys(DEFAULT_TEMPLATES) as CdmKind[]) {
    const r = rows.find(x => x.kind === k);
    out[k] = { body: r?.body ?? DEFAULT_TEMPLATES[k], custom: !!r, updatedAt: r ? r.updatedAt.toISOString() : null };
  }
  return out;
}

/** Save a kind's wording; an empty body puts the Hub's own wording back. */
export async function saveTemplate(kind: unknown, body: unknown, userId: number) {
  if (!isCdmKind(kind)) return err("Unknown letter");
  const text = typeof body === "string" ? body.replace(/\r/g, "").trim().slice(0, 20000) : "";
  if (!text) { await prisma.hsCdmTemplate.deleteMany({ where: { kind } }); return { ok: true as const }; }
  const bad = unknownFields(text);
  if (bad.length) return err(`The Hub doesn't know {{${bad[0]}}}: use only the placeholders listed`);
  if (text.length < 200) return err("The wording looks too short");
  await prisma.hsCdmTemplate.upsert({ where: { kind }, update: { body: text, updatedById: userId }, create: { kind, body: text, updatedById: userId } });
  return { ok: true as const };
}

// ── A pack's letters ─────────────────────────────────────────────────────────────────────────

const PACK = { id: true, productionId: true, company: { select: { name: true } }, production: { select: { name: true, startDate: true, endDate: true, bdClient: { select: { name: true } } } } } as const;

async function venuesText(productionId: number) {
  const v = await venueOptions(productionId).catch(() => []);
  const names = [...new Set(v.map(x => x.venueName).filter(Boolean))];
  return names.length > 6 ? `${names.slice(0, 6).join(", ")} and ${names.length - 6} more tour stops` : names.join(", ");
}

export async function packLetters(packId: number) {
  const rows = await prisma.hsCdmLetter.findMany({ where: { packId }, orderBy: { id: "asc" } });
  return rows.map(publicShape);
}
function publicShape(l: Awaited<ReturnType<typeof prisma.hsCdmLetter.findFirstOrThrow>>) {
  return {
    id: l.id, kind: l.kind as CdmKind, partyName: l.partyName, partyContact: l.partyContact, partyEmail: l.partyEmail, clientName: l.clientName, scope: l.scope,
    startDate: l.startDate?.toISOString().slice(0, 10) ?? null, endDate: l.endDate?.toISOString().slice(0, 10) ?? null, body: l.body, status: l.status,
    link: l.code && l.status !== "draft" ? hubUrl(`/cdm/${l.code}`) : null, sentAt: l.sentAt?.toISOString() ?? null, emailed: l.emailed,
    partySignedName: l.partySignedName, partyPosition: l.partyPosition, partySignature: l.partySignature, partySignedAt: l.partySignedAt?.toISOString() ?? null,
    psgName: l.psgName, psgSignature: l.psgSignature, psgAt: l.psgAt?.toISOString() ?? null, createdAt: l.createdAt.toISOString(),
    problems: letterProblems(l),
  };
}
export type CdmLetterRow = ReturnType<typeof publicShape>;

/** A new draft, its wording from the template for its kind with what the Hub knows filled in. */
export async function createLetter(packId: number, b: Record<string, unknown>, userId: number) {
  if (!isCdmKind(b.kind)) return err("Choose which letter");
  const pack = await prisma.hsShowPack.findUnique({ where: { id: packId }, select: PACK });
  if (!pack) return err("Not found", 404);
  const kind = b.kind;
  const client = str(b.clientName, 200) || pack.production.bdClient?.name || "";
  const partyName = str(b.partyName, 200) || (clientAppoints(kind) ? client : "");
  if (!partyName) return err(clientAppoints(kind) ? "Give the client's name" : `Give the ${CDM_KIND_SHORT[kind].toLowerCase()}'s name`);
  const partyEmail = str(b.partyEmail, 200);
  if (partyEmail && !okEmail(partyEmail)) return err("That email address doesn't look right");
  const scope = str(b.scope, 2000) || null;
  // No dates typed: the production's own
  const typed = b.startDate !== undefined || b.endDate !== undefined;
  const startDate = typed ? day(b.startDate) : pack.production.startDate, endDate = typed ? day(b.endDate) : pack.production.endDate;
  if (startDate && endDate && endDate < startDate) return err("The end date is before the start date");
  const tpl = (await templates())[kind].body;
  const body = fillTemplate(tpl, {
    date: letterDate(new Date()), company: pack.company.name, party: partyName, contact: str(b.partyContact, 200) || partyName,
    client: clientAppoints(kind) ? partyName : client, production: pack.production.name, venues: await venuesText(pack.productionId), scope: scope ?? "", period: periodText(startDate, endDate),
  });
  const l = await prisma.hsCdmLetter.create({
    data: { packId, kind, partyName, partyContact: str(b.partyContact, 200) || null, partyEmail: partyEmail || null, clientName: clientAppoints(kind) ? partyName : client || null, scope, startDate, endDate, body, createdById: userId },
  });
  return publicShape(l);
}

/** Change a draft: its details and wording. Once sent it's taken back first (which clears the link). */
export async function saveLetter(id: number, b: Record<string, unknown>) {
  const l = await prisma.hsCdmLetter.findUnique({ where: { id } });
  if (!l) return err("Not found", 404);
  if (l.status !== "draft") return err("Take it back to edit it first: the signing link stops working", 409);
  const data: Record<string, unknown> = {};
  if (b.partyName !== undefined) { const v = str(b.partyName, 200); if (!v) return err("Give the other party's name"); data.partyName = v; }
  if (b.partyContact !== undefined) data.partyContact = str(b.partyContact, 200) || null;
  if (b.partyEmail !== undefined) { const v = str(b.partyEmail, 200); if (v && !okEmail(v)) return err("That email address doesn't look right"); data.partyEmail = v || null; }
  if (b.clientName !== undefined) data.clientName = str(b.clientName, 200) || null;
  if (b.scope !== undefined) data.scope = str(b.scope, 2000) || null;
  if (b.startDate !== undefined) data.startDate = day(b.startDate);
  if (b.endDate !== undefined) data.endDate = day(b.endDate);
  if (b.body !== undefined) { const v = typeof b.body === "string" ? b.body.replace(/\r/g, "").trim().slice(0, 20000) : ""; if (v.length < 200) return err("The letter looks too short"); data.body = v; }
  const s = (data.startDate ?? l.startDate) as Date | null, e = (data.endDate ?? l.endDate) as Date | null;
  if (s && e && e < s) return err("The end date is before the start date");
  return publicShape(await prisma.hsCdmLetter.update({ where: { id }, data }));
}

/** Send it to the other party to sign: a new link, emailed to them (the sender is the reply-to). */
export async function sendLetter(id: number, me: { userId: number; name: string }, message: string | null) {
  const l = await prisma.hsCdmLetter.findUnique({ where: { id }, include: { pack: { select: PACK } } });
  if (!l) return err("Not found", 404);
  if (l.status !== "draft") return err("It's already been sent", 409);
  const problems = letterProblems(l);
  if (problems.length) return { ...err(problems[0]), problems };
  const code = crypto.randomBytes(24).toString("base64url");
  const done = await prisma.hsCdmLetter.updateMany({ where: { id, status: "draft" }, data: { status: "sent", code, sentAt: new Date(), sentById: me.userId, emailed: false } });
  if (!done.count) return err("It's already been sent", 409);
  const link = hubUrl(`/cdm/${code}`);
  const company = l.pack.company.name, show = l.pack.production.name;
  const intro = message?.trim() || `Please read and sign the attached CDM appointment for ${show}.`;
  let emailed = false;
  if (mailConfigured() && !/\.test$/i.test(l.partyEmail!)) {
    const replyTo = (await prisma.user.findUnique({ where: { id: me.userId }, select: { email: true } }))?.email ?? undefined;
    try {
      await sendEmail({
        keep: { kind: "cdm" },
        to: l.partyEmail!, replyTo, fromName: company,
        subject: `${show}: CDM appointment to sign (${CDM_KIND_SHORT[l.kind as CdmKind].toLowerCase()})`,
        html: messageHtml(`Dear ${l.partyContact || l.partyName},\n\n${intro}\n\n${cdmTitle(l.kind as CdmKind)}\n\nRead and sign it here (no login needed):\n${link}\n\nOnce you've signed, ${company} countersigns and we'll email you the signed copy.\n\n${me.name || company}\n${company}`),
      });
      emailed = true;
    } catch (e) { console.error("[cdm] email failed", (e as Error)?.message ?? e); }
  }
  if (emailed) await prisma.hsCdmLetter.update({ where: { id }, data: { emailed: true } });
  return { ok: true as const, link, emailed };
}

/** Back to a draft to change it: the link stops working and any signature comes off. */
export async function takeBack(id: number) {
  const l = await prisma.hsCdmLetter.findUnique({ where: { id }, select: { status: true } });
  if (!l) return err("Not found", 404);
  if (l.status === "draft") return { ok: true as const };
  if (l.status === "signed") return err("It's signed by both: start a new letter instead", 409);
  await prisma.hsCdmLetter.update({
    where: { id },
    data: { status: "draft", code: null, sentAt: null, emailed: false, partySignedName: null, partyPosition: null, partySignature: null, partySignedAt: null, partySignedIp: null },
  });
  return { ok: true as const };
}

export async function deleteLetter(id: number) {
  const l = await prisma.hsCdmLetter.findUnique({ where: { id }, select: { status: true } });
  if (!l) return err("Not found", 404);
  if (l.status === "signed") return err("A letter signed by both is kept", 409);
  await prisma.hsCdmLetter.delete({ where: { id } });
  return { ok: true as const };
}

async function serverLogo() {
  try {
    const buf = await fs.readFile(path.join(process.cwd(), "public", "psg-logo.png"));
    return { dataUrl: `data:image/png;base64,${buf.toString("base64")}`, w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  } catch { return null; }
}

function pdfShape(l: Awaited<ReturnType<typeof prisma.hsCdmLetter.findFirstOrThrow>>, company: string, production: string): CdmPdfLetter {
  return {
    id: l.id, kind: l.kind as CdmKind, company, production, partyName: l.partyName, partyContact: l.partyContact, body: l.body, date: l.sentAt ?? l.createdAt, status: l.status,
    partySignedName: l.partySignedName, partyPosition: l.partyPosition, partySignature: l.partySignature, partySignedAt: l.partySignedAt, psgName: l.psgName, psgSignature: l.psgSignature, psgAt: l.psgAt,
  };
}

/** A director countersigns once the other party has signed; the signed copy goes to them by email. */
export async function countersign(id: number, me: { userId: number; name: string; role: string }, signature: unknown) {
  if (me.role !== "admin") return err("Only a director (an admin) countersigns", 403);
  if (!okPng(signature)) return err("Sign it first");
  const l = await prisma.hsCdmLetter.findUnique({ where: { id }, include: { pack: { select: PACK } } });
  if (!l) return err("Not found", 404);
  if (l.status !== "party_signed") return err(l.status === "signed" ? "It's already countersigned" : "They sign it first", 409);
  const done = await prisma.hsCdmLetter.updateMany({ where: { id, status: "party_signed" }, data: { status: "signed", psgById: me.userId, psgName: me.name || null, psgSignature: signature, psgAt: new Date() } });
  if (!done.count) return err("It's already countersigned", 409);
  const signed = await prisma.hsCdmLetter.findUniqueOrThrow({ where: { id } });
  let emailed = false;
  if (signed.partyEmail && mailConfigured() && !/\.test$/i.test(signed.partyEmail)) {
    try {
      const pdf = buildCdmPdf(pdfShape(signed, l.pack.company.name, l.pack.production.name), await serverLogo());
      const base64 = Buffer.from(pdf.output("arraybuffer")).toString("base64");
      await sendEmail({
        keep: { kind: "cdm" },
        to: signed.partyEmail, fromName: l.pack.company.name,
        subject: `${l.pack.production.name}: signed CDM appointment`,
        html: messageHtml(`Dear ${signed.partyContact || signed.partyName},\n\nThank you for signing. ${l.pack.company.name} has now countersigned, and the signed ${cdmTitle(signed.kind as CdmKind).toLowerCase()} is attached for your records.\n\n${me.name || l.pack.company.name}\n${l.pack.company.name}`),
        attachments: [{ name: `CDM-appointment-${id}.pdf`, contentType: "application/pdf", base64 }],
      });
      emailed = true;
    } catch (e) { console.error("[cdm] signed copy email failed", (e as Error)?.message ?? e); }
  }
  return { ok: true as const, emailed };
}

/** The letter for the PDF the page makes. */
export async function letterPdfData(id: number) {
  const l = await prisma.hsCdmLetter.findUnique({ where: { id }, include: { pack: { select: PACK } } });
  return l ? pdfShape(l, l.pack.company.name, l.pack.production.name) : null;
}

// ── The signing link: read and sign, no login ───────────────────────────────────────────────

async function byCode(code: string) {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(code)) return null;
  const l = await prisma.hsCdmLetter.findUnique({ where: { code }, include: { pack: { select: PACK } } });
  return l && l.status !== "draft" ? l : null;
}

export async function publicLetter(code: string) {
  const l = await byCode(code);
  if (!l) return null;
  const view: CdmPdfLetter & { title: string } = {
    id: l.id, kind: l.kind as CdmKind, company: l.pack.company.name, production: l.pack.production.name, partyName: l.partyName, partyContact: l.partyContact, body: l.body,
    date: l.sentAt ?? l.createdAt, status: l.status, partySignedName: l.partySignedName, partyPosition: l.partyPosition, partySignature: l.partySignature, partySignedAt: l.partySignedAt,
    psgName: l.psgName, psgSignature: l.psgSignature, psgAt: l.psgAt, title: cdmTitle(l.kind as CdmKind),
  };
  return view;
}

export async function signPublic(code: string, b: Record<string, unknown>, ip: string) {
  const l = await byCode(code);
  if (!l) return err("This signing link isn't working any more. Please reply to the email it came in.", 404);
  if (l.status !== "sent") return err("This letter has already been signed", 409);
  const name = str(b.name, 120), position = str(b.position, 120);
  if (b.agree !== true) return err(clientAppoints(l.kind as CdmKind) ? "Tick to confirm you're making this appointment for the client" : "Tick to confirm you accept this appointment");
  if (name.length < 2) return err("Type your full name");
  if (!okPng(b.signature)) return err("Sign in the box");
  const done = await prisma.hsCdmLetter.updateMany({
    where: { id: l.id, status: "sent" },
    data: { status: "party_signed", partySignedName: name, partyPosition: position || null, partySignature: b.signature as string, partySignedAt: new Date(), partySignedIp: ip.slice(0, 60) },
  });
  if (!done.count) return err("This letter has already been signed", 409);
  const directors = (await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } })).map(u => u.id);
  const to = [...new Set([...directors, l.sentById].filter((u): u is number => !!u))];
  await notify(to, { kind: "hs_ra", title: `${l.pack.production.name}: ${l.partyName} signed the CDM appointment`, body: `${CDM_KIND_SHORT[l.kind as CdmKind]}: ready for a director to countersign`, link: `/productions/${l.pack.productionId}?section=hs` }).catch(() => null);
  return { ok: true as const };
}

/** Letters across shows still waiting for a signature (Health & Safety › Show RAMS and CPPs). */
export async function lettersWaiting(productionIds: number[] | null) {
  const rows = await prisma.hsCdmLetter.findMany({
    where: { status: { in: ["sent", "party_signed"] }, ...(productionIds ? { pack: { productionId: { in: productionIds } } } : {}) },
    orderBy: { sentAt: "asc" }, take: 200,
    select: { id: true, kind: true, partyName: true, status: true, sentAt: true, pack: { select: { productionId: true, production: { select: { name: true } } } } },
  });
  return rows.map(r => ({ id: r.id, kind: r.kind as CdmKind, partyName: r.partyName, status: r.status, sentAt: r.sentAt?.toISOString() ?? null, productionId: r.pack.productionId, show: r.pack.production.name }));
}
