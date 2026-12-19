// Events stage 2.5 (19 Dec 2026, mock-up "Contract and insurance"): the PSG Event T&Cs (versions), each event's
// contract and variations signed online by the client, PSG's own cover and the event's insurance.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { safeJson } from "@/lib/parse";
import { londonToday } from "@/lib/today";
import { STARTER_CANCELLATION, STARTER_TERMS } from "@/lib/eventTermsText";
import {
  cancellationRows, certSummary, cleanInsurance, contractBody, datesLine, feeSummary, insuranceRows, typeLabel, variationBody,
  CONTRACT_STATUS, type CancelBand, type PsgCover,
} from "@/lib/eventsCore";

/** The events lead and directors make and send contracts; Finance look. Directors change the T&Cs and PSG's cover. */
export const canEditContract = (r: string | null) => r === "lead" || r === "director";
export const canEditTerms = (r: string | null) => r === "director";
const PSG_COVER = "events.psgInsurance";

export async function currentTerms() {
  const t = await prisma.eventTerms.findFirst({ orderBy: { version: "desc" } });
  return t
    ? { version: t.version, body: t.body, bands: safeJson<CancelBand[]>(t.cancellation, STARTER_CANCELLATION), publishedAt: t.publishedAt, publishedName: t.publishedName, starter: false }
    : { version: 0, body: STARTER_TERMS, bands: STARTER_CANCELLATION, publishedAt: null, publishedName: null, starter: true };
}
export async function termsVersion(v: number) {
  if (!v) return { version: 0, body: STARTER_TERMS, bands: STARTER_CANCELLATION };
  const t = await prisma.eventTerms.findUnique({ where: { version: v } });
  return t ? { version: t.version, body: t.body, bands: safeJson<CancelBand[]>(t.cancellation, STARTER_CANCELLATION) } : null;
}
export async function psgCover(): Promise<PsgCover | null> {
  const s = await prisma.setting.findUnique({ where: { key: PSG_COVER } });
  return s ? safeJson<PsgCover | null>(s.value, null) : null;
}
export async function savePsgCover(c: PsgCover) {
  const value = JSON.stringify(c);
  await prisma.setting.upsert({ where: { key: PSG_COVER }, create: { key: PSG_COVER, value }, update: { value } });
}

async function particulars(eventId: number) {
  const e = await prisma.eventRecord.findUnique({
    where: { id: eventId },
    select: { eventType: true, contactName: true, liveStart: true, liveEnd: true, feeType: true, fee: true, feeWeekly: true, feeEvery: true, feeInAdvance: true, productionId: true,
      production: { select: { name: true, startDate: true, endDate: true, venue: true, venueRef: { select: { name: true, city: true } }, bdClient: { select: { name: true } } } } },
  });
  if (!e) return null;
  const payments = await prisma.feeStage.count({ where: { productionId: e.productionId, kind: "event" } });
  const p = e.production;
  return {
    event: p.name, type: typeLabel(e.eventType), client: p.bdClient?.name ?? e.contactName ?? "The client", contact: e.contactName,
    place: p.venueRef ? [p.venueRef.name, p.venueRef.city].filter(Boolean).join(", ") : p.venue,
    dates: datesLine(p.startDate, e.liveStart, e.liveEnd, p.endDate),
    fee: feeSummary({ feeType: e.feeType, fee: e.fee, feeWeekly: e.feeWeekly, feeEvery: e.feeEvery, feeInAdvance: e.feeInAdvance, payments }),
  };
}

const dmy = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }) : null);

export async function contractsJson(eventId: number) {
  const [rows, rec, psg, terms, bookings, info] = await Promise.all([
    prisma.eventContract.findMany({ where: { eventRecordId: eventId }, orderBy: [{ kind: "asc" }, { number: "asc" }, { id: "asc" }], select: { id: true, kind: true, number: true, title: true, body: true, amount: true, termsVersion: true, status: true, code: true, sentAt: true, sentTo: true, emailed: true, partyName: true, partySignedName: true, partyPosition: true, partySignedAt: true, createdAt: true } }),
    prisma.eventRecord.findUnique({ where: { id: eventId }, select: { insurance: true } }),
    psgCover(), currentTerms(),
    prisma.eventBooking.findMany({ where: { eventRecordId: eventId, status: { not: "cancelled" }, supplierId: { not: null } }, select: { supplier: { select: { id: true, insuranceExpiry: true, insuranceCover: true, certificates: { select: { kind: true, receivedAt: true, expiresAt: true } } } } } }),
    particulars(eventId),
  ]);
  const today = londonToday();
  const seen = new Map<number, boolean>();
  for (const b of bookings) if (b.supplier && !seen.has(b.supplier.id)) seen.set(b.supplier.id, certSummary(b.supplier.certificates, b.supplier.insuranceExpiry || b.supplier.insuranceCover ? { expiresAt: b.supplier.insuranceExpiry } : null, today).tone === "good");
  const insurance = cleanInsurance(safeJson(rec?.insurance ?? null, {}));
  const contract = rows.find(r => r.kind === "contract" && r.status !== "cancelled") ?? null;
  const bandsFor = contract?.status === "signed" && contract.termsVersion != null ? (await termsVersion(contract.termsVersion))?.bands ?? terms.bands : terms.bands;
  const todayIso = typeof today === "string" ? today : new Date(today).toISOString().slice(0, 10);
  return {
    contracts: rows.map(r => ({ ...r, show: CONTRACT_STATUS[r.status as keyof typeof CONTRACT_STATUS] ?? { label: r.status, tone: null }, link: r.code ? `/event-contract/${r.code}` : null, signedOn: dmy(r.partySignedAt) })),
    contract: contract ? { id: contract.id, status: contract.status, signedOn: dmy(contract.partySignedAt), signedBy: contract.partySignedName, termsVersion: contract.termsVersion } : null,
    fee: info?.fee ?? null,
    insurance, insuranceRows: insuranceRows(psg, insurance, { total: seen.size, ok: [...seen.values()].filter(Boolean).length }, todayIso),
    cancellation: cancellationRows(bandsFor), terms: { version: terms.version, starter: terms.starter },
  };
}

export const newCode = () => crypto.randomBytes(24).toString("base64url");

/** A new draft contract (from the current T&Cs) or variation. Only one live contract per event. */
export async function createContract(eventId: number, userId: number, b: Record<string, unknown>) {
  const info = await particulars(eventId);
  if (!info) return { error: "Event not found", status: 404 };
  if (b.kind === "variation") {
    const signed = await prisma.eventContract.findFirst({ where: { eventRecordId: eventId, kind: "contract", status: "signed" } });
    if (!signed) return { error: "Variations follow a signed contract", status: 409 };
    const description = typeof b.description === "string" ? b.description.trim().slice(0, 4000) : "";
    if (!description) return { error: "Say what changes", status: 400 };
    const amount = b.amount === "" || b.amount == null ? null : Number(b.amount);
    if (amount != null && (!Number.isFinite(amount) || Math.abs(amount) > 10_000_000)) return { error: "That fee change isn't valid", status: 400 };
    const number = (await prisma.eventContract.count({ where: { eventRecordId: eventId, kind: "variation" } })) + 1;
    return { row: await prisma.eventContract.create({ data: { eventRecordId: eventId, kind: "variation", number, title: `Variation ${number}`, amount, partyName: info.client, createdById: userId,
      body: variationBody({ event: info.event, client: info.client, number, description, amount, contractSigned: dmy(signed.partySignedAt) }) } }) };
  }
  if (await prisma.eventContract.findFirst({ where: { eventRecordId: eventId, kind: "contract", status: { not: "cancelled" } } })) return { error: "This event already has a contract: withdraw it first, or send a variation", status: 409 };
  const t = await currentTerms();
  return { row: await prisma.eventContract.create({ data: { eventRecordId: eventId, kind: "contract", title: "Event management contract", termsVersion: t.version, partyName: info.client, createdById: userId,
    body: contractBody({ ...info, terms: t.body, termsVersion: t.version, bands: t.bands }) } }) };
}

/** The signing link's view: the document and whether it's signed. */
export async function publicContract(code: string) {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(code)) return null;
  const c = await prisma.eventContract.findUnique({ where: { code }, select: { id: true, kind: true, title: true, body: true, status: true, partyName: true, partySignedName: true, partyPosition: true, partySignedAt: true, partySignature: true, eventRecord: { select: { production: { select: { name: true } } } } } });
  if (!c || (c.status !== "sent" && c.status !== "signed")) return null;
  return { id: c.id, kind: c.kind, title: c.title, body: c.body, status: c.status, partyName: c.partyName, event: c.eventRecord.production.name, signedName: c.partySignedName, position: c.partyPosition, signedAt: c.partySignedAt, signature: c.partySignature };
}

/** The client signs: a tick, their name, position and a drawn signature. */
export async function signContract(code: string, b: Record<string, unknown>, ip: string) {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(code)) return { error: "This signing link isn't working", status: 404 };
  const c = await prisma.eventContract.findUnique({ where: { code } });
  if (!c || c.status !== "sent") return { error: c?.status === "signed" ? "This has already been signed" : "This signing link isn't working any more", status: c?.status === "signed" ? 409 : 404 };
  if (b.agree !== true) return { error: "Tick to say you've read it and agree", status: 400 };
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 120) : "";
  if (name.length < 2) return { error: "Type your full name", status: 400 };
  const sig = typeof b.signature === "string" && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(b.signature) && b.signature.length < 400_000 ? b.signature : null;
  if (!sig) return { error: "Sign in the box", status: 400 };
  const position = typeof b.position === "string" ? b.position.trim().slice(0, 120) || null : null;
  const done = await prisma.eventContract.updateMany({ where: { id: c.id, status: "sent" }, data: { status: "signed", partySignedName: name, partyPosition: position, partySignature: sig, partySignedAt: new Date(), partySignedIp: ip.slice(0, 64) || null } });
  if (!done.count) return { error: "This has already been signed", status: 409 };
  return { ok: true, id: c.id, eventRecordId: c.eventRecordId, kind: c.kind, title: c.title };
}
