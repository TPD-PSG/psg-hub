"use client";

// Hires: a hire starts as a quote (pencilled on availability, holds nothing), is confirmed (holds
// its kit from going out to coming back), goes out and comes back. While editing, each line shows
// what's free over the hire's dates, counting every other confirmed hire. An event quote is a hire
// split into sections (3 Dec 2026), each with its own kit, charges, dates if it needs them, and margin.
import { addClient, addVenue } from "@/components/QuickAdd";
import SearchSelect from "@/components/SearchSelect";
import VenuePicker from "@/components/VenuePicker";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { clientAddressText } from "@/lib/clientAddress";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { hireDays, hireTotals, quoteValidDays, weeksFor } from "@/lib/rentals";
import { downloadHirePDF, hirePdfUrl, type HireForPdf } from "@/lib/hirePdf";
import { fmtDate } from "@/lib/format";
import { MILE_RATE } from "@/lib/hireCosts";
import { card, h2, muted, btnSolid, btnLine, input, label as lbl } from "@/lib/twsUi";
import { RentalsHeader, Chip, api } from "@/components/rentals/shared";
import { gbp, day, todayIso, addDays, HIRE_TONE, hireLabel, type RentalsData, type HireRow } from "@/components/rentals/format";
import { SOURCE_LABEL, needsPricing, pricingDue, pricingOverdue } from "@/lib/rentalsWebCore";
import LineEditor from "@/components/rentals/LineEditor";
import SectionsEditor, { blankSection, windowOf, marginText, kg, type SecForm, type SecLine, type ChargeForm, type HireWindow } from "@/components/rentals/SectionsEditor";
import CrewJobs from "@/components/CrewJobs";
import CrewDays from "@/components/rentals/CrewDays";
import { useCrewCapacity, type CapacityIn } from "@/components/rentals/CrewCapacity";
import HireCosts from "@/components/rentals/HireCosts";
import CrewLineRow, { blankCrewLine, chargeQty, crewForm, crewBody, type CrewRatePick } from "@/components/rentals/CrewLineRow";
import FinanceFlag, { type Flag } from "@/components/rentals/FinanceFlag";
import DamagePhotos, { type PhotoRow } from "@/components/rentals/DamagePhotos";

type Short = { productId: number; name: string; wanted: number; free: number; short: number };
const BOOKING_STATUS: Record<string, string> = { quote: "Quote", pencil: "Pencil", confirmed: "Confirmed", cancelled: "Cancelled" };
const gapsOf = (raw: string | null | undefined): { role: string; date: string | null }[] => { try { const v = raw ? JSON.parse(raw) : []; return Array.isArray(v) ? v : []; } catch { return []; } };
type Full = HireRow & Omit<HireForPdf, "lines" | "charges" | "sections" | "pdfDetail"> & { lines: (HireForPdf["lines"][number] & { productId: number })[]; shortages: Short[]; totals?: { net: number; gross: number };
  invoice: { id: number; status: string; reference: string | null; netAmount: number; vatAmount: number; dueDate: string | null } | null;
  financeFlags: Flag[]; // its "ready to invoice" flag, and a crew job's fees before the job (12 Dec 2026)
  feesFirst?: boolean | null; client?: { id: number; name: string; creditTerms: string } | null;
  crewPlans?: { id: number; status: string; quoteGaps: string | null }[]; // its crew booking (11 Dec 2026)
  flexNumber?: string | null; // for crew expenses
  photos: PhotoRow[]; // damage photos from its check-in
  versions: Version[]; quoteChanged: boolean | null; copiedFrom: string | null; acceptedVersion: number | null;
  subHires: SubHire[]; charges: { description: string; quantity: number; unitPrice: number; unitCost?: number | null; sectionId?: number | null; crewJobId?: number | null; costId?: number | null; crewRole?: string | null; crewPeople?: number | null; crewDays?: number | null; crewDate?: string | null; crewStart?: string | null; crewEnd?: string | null; crewUnit?: string | null; crewDayUnits?: number | null; crewActivity?: string | null }[];
  costs?: { quantity: number; unitCost: number; sectionId: number | null }[]; // travel and stay, for the margin
  sections: { id: number; name: string; outDate: string | null; returnDate: string | null; chargeDays: number | null; chargeWeeks?: number | null }[]; pdfDetail: string };
type SubHire = { id: number; description: string; quantity: number; status: string; supplierName: string | null; cost: number | null; sectionId?: number | null; product: { id: number; name: string } | null; financeFlag?: Flag | null };
type Version = { id: number; number: number; netAmount: number; grossAmount: number; sentAt: string | null; note: string | null; createdAt: string; createdBy: { name: string } | null };
const OFFLINE = "Couldn't reach the Hub. Check your connection and try again.";
const offline = () => { void alertDialog(OFFLINE); return null; };
const SUB_STATUS: Record<string, string> = { needed: "Needed", ordered: "Ordered", received: "Received", returned: "Sent back" };
type Charge = ChargeForm;
type Kind = "hire" | "crew";
type Form = { id?: number; kind: Kind; status: string; title: string; clientId: string; clientName: string; clientEmail: string; clientAddress: string; productionId: string; outDate: string; returnDate: string; notes: string; lines: SecLine[];
  chargeDays: string; chargeWeeks: string; rateBasis: string; discountPct: string; dealPrice: string; vatRate: string; paymentTerms: string; customerPo: string; feesFirst: string; flexNumber: string; delivery: string; deliveryTo: string; validUntil: string; terms: string; charges: Charge[];
  sections: SecForm[]; pdfDetail: string };
const str = (n: number | null | undefined) => (n == null ? "" : String(n));
// Back (or done) and not yet sent to Finance to invoice; a crew job whose fees went first only if more was added since (12 Dec 2026)
const needsInvoicing = (h: HireRow) => h.status === "returned" && !h.invoiceFlagged && !h.invoice && (h.fees?.net == null || (h.net ?? 0) - h.fees.net > 0.005);
const FILTERS = [["live", "Coming up & out"], ["quote", "Quotes"], ["pricing", "Needs pricing"], ["toinvoice", "To invoice"], ["done", "Returned / done"], ["cancelled", "Cancelled"], ["all", "All"]] as const;

// A venue from Venues as the quote's "Venue / site" (8 Dec 2026): its name, then its full address a part
// to a line (street, town, postcode, and the country when it isn't the UK), skipping any part the
// address already has. No address on file: its loading address from the drop-off details instead.
type VenueAddr = { name: string; city: string | null; address: string | null; postcode: string | null; country?: string | null; dropOff?: { loadingAddress: string | null; loadingPostcode: string | null } | null };
function venueText(v: VenueAddr) {
  const parts = (t: string | null | undefined) => (t ?? "").split(/[\n,]+/).map(x => x.trim()).filter(Boolean);
  const own = parts(v.address).length > 0;
  const lines = own ? parts(v.address) : parts(v.dropOff?.loadingAddress);
  const has = (x: string) => lines.some(l => l.toLowerCase().includes(x.toLowerCase()));
  for (const x of [v.city, own ? v.postcode : v.dropOff?.loadingPostcode ?? v.postcode]) if (x && x.trim() && !has(x.trim())) lines.push(x.trim());
  if (v.country && v.country !== "GB") lines.push(v.country);
  return [v.name, ...lines.filter(l => l.toLowerCase() !== v.name.toLowerCase())].join("\n");
}

export default function Hires({ initial, openId, startNew, startEvent = false, startCrew = false, startPick = false }: { initial: RentalsData; openId: number | null; startNew: boolean; startEvent?: boolean; startCrew?: boolean; startPick?: boolean }) {
  const [data, setData] = useState(initial);
  const router = useRouter();
  const { space, products, packages, productions } = data;
  const S = `/api/spaces/${space.slug}/rentals`;
  // A new quote: a kit hire (its kit, and crew if it needs it), an event quote in sections, or a crew-only job (8 Dec 2026)
  const fresh = (event = false, kind: Kind = "hire"): Form => ({ kind, status: "quote", title: "", clientId: "", clientName: "", clientEmail: "", clientAddress: "", productionId: "", outDate: todayIso(), returnDate: addDays(todayIso(), 2), notes: "", lines: [],
    chargeDays: "", chargeWeeks: "", rateBasis: "week", discountPct: "", dealPrice: "", vatRate: "20", paymentTerms: "", customerPo: "", feesFirst: "", flexNumber: "", delivery: "", deliveryTo: "", validUntil: addDays(todayIso(), quoteValidDays(kind)), terms: "", charges: kind === "crew" ? [blankCrewLine(null, todayIso())] : [],
    sections: event ? [blankSection("Main")] : [], pdfDetail: "lines" });
  const [form, setForm] = useState<Form | null>(startNew ? fresh(startEvent, startCrew ? "crew" : "hire") : null);
  // Venues from the Venues directory to pick from (crew jobs 8 Dec 2026; kit hires too, 17 Dec 2026), loaded once a quote is open
  const [venues, setVenues] = useState<{ id: number; name: string; city: string | null; address: string | null; postcode: string | null }[] | null>(null);
  const formOpen = !!form;
  useEffect(() => { if (formOpen && !venues) fetch("/api/venues?list=1").then(r => (r.ok ? r.json() : [])).then(v => setVenues(Array.isArray(v) ? v : [])).catch(() => setVenues([])); }, [formOpen, venues]);
  const [picking, setPicking] = useState(startPick); // "+ New quote" asks which kind (opened straight away from the home page's button)
  const [shorts, setShorts] = useState<Short[]>([]);
  const [free, setFree] = useState<Map<number, number> | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("live");
  const [busy, setBusy] = useState(false);
  const [full, setFull] = useState<Full | null>(null); // the hire as last saved (for its PDF and invoice)
  const [finalTo, setFinalTo] = useState<string | null>(null); // where a website request's final price goes (null: its client email)
  // Weekly offers (11 Dec 2026): kit on an approved offer these dates sit within, and its % off
  const [offerPcts, setOfferPcts] = useState<{ key: string; pcts: Record<number, number> }>({ key: "", pcts: {} });
  const [preview, setPreview] = useState<string | null>(null);
  const [backTo, setBackTo] = useState<number | null>(null); // the version loaded into the form, not saved yet
  const [dup, setDup] = useState<{ title: string; outDate: string } | null>(null);
  const [crewRates, setCrewRates] = useState<CrewRatePick[]>([]); // the space's crew rates, for crew lines on the quote
  // eslint-disable-next-line react-hooks/exhaustive-deps -- loaded once the hire form opens
  useEffect(() => { if (form && !crewRates.length) fetch(`${S}/crew-rates`).then(r => (r.ok ? r.json() : { rates: [] })).then(j => setCrewRates(j.rates ?? [])).catch(() => {}); }, [!!form]);
  const [subForm, setSubForm] = useState<{ productId: string; quantity: string; supplierName: string; cost: string; sectionId: string } | null>(null);

  const reload = async () => { const d = await api<RentalsData>(S); if (d) setData(d); };
  const open = async (id: number) => {
    const h = await api<Full>(`/api/rentals/hires/${id}`);
    if (!h) return;
    loaded(h);
  };
  const loaded = (h: Full) => { setShorts(h.shortages); setFull(h); setForm(toForm(h)); setBackTo(null); };
  // The form for a hire as saved, or as one of its quote versions was (to go back to it)
  const toForm = (h: Full): Form => {
    const at = (sid: number | null | undefined) => { const i = sid == null ? -1 : h.sections.findIndex(x => x.id === sid); return i < 0 ? null : i; };
    return { id: h.id, kind: h.kind === "crew" ? "crew" : "hire", status: h.status, title: h.title, clientId: h.clientId ? String(h.clientId) : "", clientName: h.clientName ?? "", clientEmail: h.clientEmail ?? "", clientAddress: h.clientAddress ?? "", productionId: h.productionId ? String(h.productionId) : "", outDate: h.outDate.slice(0, 10), returnDate: h.returnDate.slice(0, 10), notes: h.notes ?? "",
      lines: h.lines.map(l => ({ productId: l.productId, accessoryOf: l.accessoryOf ?? null, quantity: l.quantity, dayRate: l.dayRate, weekRate: l.weekRate ?? null, unitPrice: l.unitPrice ?? null, discountPct: l.discountPct ?? null, rateBasis: l.rateBasis ?? null, note: l.note, section: at(l.sectionId) })),
      chargeDays: str(h.chargeDays), chargeWeeks: str(h.chargeWeeks), rateBasis: h.rateBasis ?? "", discountPct: str(h.discountPct), dealPrice: str(h.dealPrice), vatRate: str(h.vatRate), paymentTerms: h.paymentTerms ?? "", customerPo: h.customerPo ?? "", feesFirst: h.feesFirst == null ? "" : h.feesFirst ? "yes" : "no", flexNumber: h.flexNumber ?? "", delivery: h.delivery ?? "", deliveryTo: h.deliveryTo ?? "",
      validUntil: h.validUntil?.slice(0, 10) ?? "", terms: h.terms ?? "",
      charges: h.charges.filter(c => !c.crewJobId && !c.costId).map(c => ({ description: c.description, quantity: String(c.quantity), unitPrice: String(c.unitPrice), unitCost: str(c.unitCost ?? null), section: at(c.sectionId),
        ...(c.crewRole ? { crew: crewForm(c) } : h.kind === "crew" && /^Travel(:|$)/.test(c.description) ? { travel: { note: c.description.replace(/^Travel:?\s*/, "") } } : {}) })),
      sections: h.sections.map(x => ({ id: x.id, name: x.name, ownDates: !!(x.outDate && x.returnDate), outDate: x.outDate?.slice(0, 10) ?? "", returnDate: x.returnDate?.slice(0, 10) ?? "", chargeDays: str(x.chargeDays), chargeWeeks: str(x.chargeWeeks) })),
      pdfDetail: h.pdfDetail ?? "lines" };
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- opens the hire named in the link, once
  useEffect(() => { if (openId) open(openId); }, [openId]);

  // What's free over the form's dates (other hires only), refreshed as the dates change
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- no dates, nothing to look up
    if (!form || !form.outDate || !form.returnDate || form.returnDate < form.outDate) { setFree(null); return; }
    const t = setTimeout(async () => {
      const r = await fetch(`${S}/availability?from=${form.outDate}&to=${form.returnDate}${form.id ? `&exclude=${form.id}` : ""}`);
      if (!r.ok) return setFree(null);
      const j: { products: { id: number; free: number }[] } = await r.json();
      setFree(new Map(j.products.map(p => [p.id, p.free])));
    }, 250);
    return () => clearTimeout(t);
  }, [form?.outDate, form?.returnDate, form?.id, S]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => data.hires.filter(h =>
    filter === "all" ? true : filter === "live" ? ["confirmed", "out"].includes(h.status) : filter === "done" ? h.status === "returned" : filter === "toinvoice" ? needsInvoicing(h) : filter === "pricing" ? needsPricing(h) : h.status === filter), [data.hires, filter]);
  const toPrice = data.hires.filter(h => needsPricing(h));
  const lateCount = toPrice.filter(h => pricingOverdue(h)).length;
  const row = form?.id ? data.hires.find(h => h.id === form.id) : undefined; // the open hire as listed (website request details)
  const offerKey = form && form.kind !== "crew" && form.status === "quote" && /^\d{4}-\d{2}-\d{2}$/.test(form.outDate) && /^\d{4}-\d{2}-\d{2}$/.test(form.returnDate) ? `${form.outDate}|${form.returnDate}` : "";
  useEffect(() => {
    if (!offerKey) return;
    const [out, back] = offerKey.split("|");
    fetch(`${S}/offers/prices?out=${out}&back=${back}`).then(r => (r.ok ? r.json() : null)).then(j => j && setOfferPcts({ key: offerKey, pcts: j.pcts ?? {} })).catch(() => null);
  }, [S, offerKey]);
  const onOffer = offerKey && offerPcts.key === offerKey && form ? form.lines.filter(l => offerPcts.pcts[l.productId] && l.discountPct !== offerPcts.pcts[l.productId]) : [];

  const days = form && form.outDate && form.returnDate && form.returnDate >= form.outDate ? hireDays(form.outDate, form.returnDate) : 0;
  // Crew charges come from bookings on the hire's crew jobs (read-only here), in their job's section
  const secAt = (sid: number | null | undefined) => { const i = sid == null || !form ? -1 : form.sections.findIndex(x => x.id === sid); return i < 0 ? null : i; };
  // (and travel and stay the client is charged for, from its panel below)
  const crewCharges = form?.id && full?.id === form.id ? full.charges.filter(c => c.crewJobId || c.costId).map(c => ({ ...c, crewRole: c.crewRole ?? null, section: secAt(c.sectionId),
    ...(c.costId ? { note: "from Travel and stay below" } : {}) })) : [];
  // The money as the form stands (the same rules the server and PDF use); sections by their place in the list
  const charged = form && form.chargeDays.trim() !== "" ? Math.max(0, Number(form.chargeDays) || 0) : days;
  const weeksCharged = form && form.chargeWeeks.trim() !== "" ? Math.max(0, Number(form.chargeWeeks) || 0) : weeksFor(charged);
  const hireWin: HireWindow = { outDate: form?.outDate || todayIso(), returnDate: form?.returnDate || todayIso(), days: charged, weeks: weeksCharged, basis: form?.rateBasis || null };
  const totals = form ? hireTotals({
    chargeDays: charged, chargeWeeks: weeksCharged, rateBasis: form.rateBasis || null, outDate: hireWin.outDate, returnDate: hireWin.returnDate, discountPct: Number(form.discountPct) || null, dealPrice: form.dealPrice.trim() === "" ? null : Math.max(0, Number(form.dealPrice) || 0), vatRate: Number(form.vatRate) || 0,
    sections: form.sections.map((x, i) => { const w = windowOf(x, hireWin); return { id: i, name: x.name, chargeDays: w.days, chargeWeeks: w.weeks }; }),
    lines: form.lines.map(l => ({ quantity: l.quantity, unitPrice: l.unitPrice, rateBasis: l.rateBasis ?? null, discountPct: l.discountPct, sectionId: l.section ?? null, weightKg: products.find(p => p.id === l.productId)?.weightKg ?? null,
      dayRate: l.dayRate !== undefined ? l.dayRate : products.find(p => p.id === l.productId)?.dayRate ?? null, weekRate: l.weekRate !== undefined ? l.weekRate : products.find(p => p.id === l.productId)?.weekRate ?? null })),
    charges: [...form.charges.map(c => ({ quantity: chargeQty(c), unitPrice: Number(c.unitPrice) || 0, unitCost: c.unitCost.trim() === "" ? null : Number(c.unitCost) || 0, sectionId: c.section })),
      ...crewCharges.map(c => ({ quantity: c.quantity, unitPrice: c.unitPrice, unitCost: c.unitCost ?? null, sectionId: c.section }))],
    subHires: form.id && full?.id === form.id ? full.subHires.map(x => ({ cost: x.cost, sectionId: secAt(x.sectionId) })) : [],
    costs: form.id && full?.id === form.id ? (full.costs ?? []).map(x => ({ quantity: x.quantity, unitCost: x.unitCost, sectionId: secAt(x.sectionId) })) : [],
  }) : null;
  // A crew job runs from its first crew day to its last (its lines' own days, else the dates given)
  const crewSpan = (f: Form) => {
    if (f.kind !== "crew") return { outDate: f.outDate, returnDate: f.returnDate };
    const spans = f.charges.filter(c => c.crew?.date).map(c => ({ from: c.crew!.date, to: addDays(c.crew!.date, Math.max(1, Math.ceil(Number(c.crew!.days) || 1)) - 1) }));
    if (!spans.length) return { outDate: f.outDate, returnDate: f.returnDate < f.outDate ? f.outDate : f.returnDate };
    return { outDate: spans.map(x => x.from).sort()[0], returnDate: spans.map(x => x.to).sort().at(-1)! };
  };
  const body = (f: Form) => ({ kind: f.kind, ...crewSpan(f), title: f.title, clientId: f.clientId || null, clientName: f.clientName, clientEmail: f.clientEmail, clientAddress: f.clientAddress, productionId: f.productionId || null, notes: f.notes,
    sections: f.sections.map(x => ({ id: x.id ?? null, name: x.name, outDate: x.ownDates ? x.outDate : null, returnDate: x.ownDates ? x.returnDate : null, chargeDays: x.chargeDays, chargeWeeks: x.chargeWeeks ?? "" })), pdfDetail: f.pdfDetail,
    ...(["returned", "cancelled"].includes(f.status) ? {} : { lines: f.lines.filter(l => l.quantity > 0) }), chargeDays: f.chargeDays, chargeWeeks: f.chargeWeeks, rateBasis: f.rateBasis || null, discountPct: f.discountPct, dealPrice: f.dealPrice, vatRate: f.vatRate === "" ? 20 : f.vatRate, paymentTerms: f.paymentTerms, customerPo: f.customerPo, feesFirst: f.feesFirst === "yes" ? true : f.feesFirst === "no" ? false : null, flexNumber: f.flexNumber,
    delivery: f.delivery, deliveryTo: f.deliveryTo, validUntil: f.validUntil, terms: f.terms,
    charges: f.charges.filter(c => (c.crew ? c.crew.role.trim() : c.travel ? Number(c.quantity) > 0 : c.description.trim())).map(c => c.travel
      ? { description: c.travel.note.trim() ? `Travel: ${c.travel.note.trim()}` : "Travel", quantity: c.quantity, unitPrice: c.unitPrice || 0, unitCost: c.unitCost, section: c.section }
      : (c.crew
      ? { ...crewBody(c.crew), unitPrice: c.unitPrice || 0, unitCost: c.unitCost, section: c.section }
      : { description: c.description, quantity: c.quantity || 1, unitPrice: c.unitPrice || 0, unitCost: c.unitCost, section: c.section })) });

  // Staffing: each crew line's box, green when the crew directory has enough free, red with how many short
  const capLine = (c: Charge): CapacityIn | null => (!form || !c.crew?.role.trim() ? null : {
    role: c.crew.role.trim(), date: c.crew.date || (c.section != null && form.sections[c.section]?.ownDates ? form.sections[c.section].outDate : "") || crewSpan(form).outDate,
    days: form.kind === "crew" ? 1 : Number(c.crew.days) || 1, people: Number(c.crew.people) || 1 });
  const capFind = useCrewCapacity(S, form?.id, form ? form.charges.map(capLine).filter((x): x is CapacityIn => !!x) : []);
  const capOf = (c: Charge) => capFind(capLine(c));

  async function save(status?: string, allowShort = false): Promise<boolean> {
    if (!form) return false;
    setBusy(true);
    const url = form.id ? `/api/rentals/hires/${form.id}` : `${S}/hires`;
    let r: Response;
    // A dropped connection (fetch or api() throwing) clears busy and says so, rather than leaving the buttons stuck.
    try { r = await fetch(url, { method: form.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body(form), ...(status ? { status } : {}), ...(allowShort ? { allowShort: true } : {}) }) }); }
    catch { setBusy(false); await alertDialog(OFFLINE); return false; }
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.status === 409 && j.shortages) {
      setShorts(j.shortages);
      if (await confirmDialog(`${j.error}. Confirm anyway? You'll need to sub-hire the rest.`, { confirmLabel: "Confirm anyway" })) return save(status, true);
      return false;
    }
    if (!r.ok) { await alertDialog(j.error ?? "That didn't save. Try again."); return false; }
    loaded(j);
    // A client who pays before the job: the fees went to Finance on confirming (12 Dec 2026)
    const feesNote = j.fees === "flagged" ? "The fees have gone to Finance to invoice before the job. " : "";
    if (typeof j.fees === "string" && !["no", "already", "flagged"].includes(j.fees)) await alertDialog(`The fees didn't go to Finance: ${j.fees}`);
    // Confirmed with crew lines: a booking is started in Crew › Bookings too, at Quote (8 Dec 2026)
    if (j.bookingId) {
      const open = await confirmDialog(feesNote + (j.bookingConfirmed
        ? "Its crew booking is now Confirmed, with the quote's latest days and crew. People pencilled on it are still pencilled: open the booking and press Send as confirmed to tell them."
        : `The quote's crew ${j.crewMade === 1 ? "line is now a crew job" : `lines are now ${j.crewMade || "its"} crew jobs`} to fill, and a booking has been started in Crew › Bookings at Quote (nobody's told yet).`), { confirmLabel: "Open the booking", cancelLabel: "Stay here" });
      if (open) { router.push(`/spaces/${space.slug}/crew/bookings/${j.bookingId}`); return true; }
    } else if (feesNote) await alertDialog(feesNote.trim());
    else if (j.crewMade) await alertDialog(`The quote's crew ${j.crewMade === 1 ? "line is now a crew job" : `lines are now ${j.crewMade} crew jobs`} to fill. Ask people and book them under Crew, below the charges.`);
    await reload();
    return true;
  }
  // A crew job's fees before the job, and its invoice flag (12 Dec 2026)
  const feesFlag = full?.financeFlags?.find(f => f.kind === "fees") ?? null;
  const invoiceFlag = full?.financeFlags?.find(f => f.kind === "invoice") ?? null;
  const feesFirst = !!form && form.kind === "crew" && (form.feesFirst === "yes" || (form.feesFirst === "" && (() => { const c = (data.clients ?? []).find(x => String(x.id) === form.clientId); return c ? c.creditTerms !== "account" : true; })()));
  // Send to Crew bookings (11 Dec 2026): a crew quote's booking before it's confirmed, to pencil people
  async function toBookings() {
    if (!form?.id || !(await save())) return;
    setBusy(true);
    const r = await fetch(`/api/rentals/hires/${form.id}/crew-booking`, { method: "POST" }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) { await alertDialog(j?.error ?? OFFLINE); return; }
    if (await confirmDialog("A booking has been started in Crew › Bookings at Quote, so you can pencil people (nobody's told until you send). It follows this quote's changes, and confirming the quote sets it to Confirmed.", { confirmLabel: "Open the booking", cancelLabel: "Stay here" })) { router.push(`/spaces/${space.slug}/crew/bookings/${j.bookingId}`); return; }
    open(form.id);
  }
  async function confirmNew() {
    // New hire: save as a quote first, then confirm it (so the kit check runs against a saved hire)
    if (!form) return;
    if (!form.id) {
      setBusy(true);
      const created = await api<Full>(`${S}/hires`, "POST", body(form)).catch(offline);
      setBusy(false);
      if (!created) return;
      form.id = created.id;
      setForm({ ...form, id: created.id });
    }
    await save("confirmed");
  }
  async function setStatus(status: string, ask?: string) {
    if (ask && !(await confirmDialog(ask))) return;
    await save(status);
  }
  // The PDF is made from the hire as saved, so save first
  async function pdf(show: boolean) {
    if (!form) return;
    if (!(await save())) return;
    const h = await api<Full>(`/api/rentals/hires/${form.id}`);
    if (!h) return;
    if (show) setPreview(await hirePdfUrl(h)); else await downloadHirePDF(h);
  }
  // Sending the quote keeps it as a version (v1, v2…); saved first, so the version is what's on screen
  // Website requests (11 Dec 2026): save, then send the final price by email with the client's accept link
  async function sendFinal() {
    if (!form?.id || !(await save())) return;
    setBusy(true);
    const r = await api<{ emailed: string | null; link: string }>(`/api/rentals/hires/${form.id}/final-price`, "POST", { to: finalTo ?? undefined }).catch(() => null);
    setBusy(false);
    if (!r) return;
    setFinalTo(null);
    await alertDialog(r.emailed ? `Final price sent to ${r.emailed}. They can accept it from the link in the email.` : `Final price kept as sent, but the Hub can't send email here: send them this link yourself: ${r.link}`);
    open(form.id); reload();
  }
  async function keepVersion(sent: boolean) {
    if (!form?.id || !(await save())) return;
    const r = await api<{ version: number }>(`/api/rentals/hires/${form.id}/versions`, "POST", { sent });
    if (r) { open(form.id); reload(); }
  }
  async function versionHire(n: number) {
    const v = await api<{ hire: Full }>(`/api/rentals/hires/${form!.id}/versions/${n}`);
    return v ? { ...v.hire, number: `${v.hire.number} v${n}` } : null;
  }
  async function versionPdf(n: number) { const h = await versionHire(n); if (h) setPreview(await hirePdfUrl(h)); }
  async function goBackTo(n: number) {
    if (!form?.id || !full) return;
    if (!(await confirmDialog(`Put v${n}'s kit, charges, sections, dates and prices back on the form? Nothing changes until you save. Crew booked and sub-hires stay as they are now.`, { confirmLabel: `Load v${n}` }))) return;
    const h = await versionHire(n);
    if (!h) return;
    // Its products may have gone from Kit since: those lines are left off
    const gone = h.lines.filter(l => !products.some(p => p.id === l.productId));
    // Crew lines already made into crew jobs stay as they are (like the crew booked), so the version's aren't loaded again
    const madeCrew = full.charges.some(c => c.crewJobId && c.crewRole);
    const f = toForm({ ...full, ...h, id: form.id, status: form.status, number: full.number, lines: h.lines.filter(l => !gone.includes(l)), notes: form.notes,
      charges: madeCrew ? h.charges.filter(c => !c.crewRole) : h.charges } as Full);
    setForm(f); setBackTo(n);
    if (gone.length) await alertDialog(`${gone.length} line${gone.length === 1 ? "" : "s"} left off: ${gone.map(l => l.product.name).join(", ")} ${gone.length === 1 ? "is" : "are"} no longer in Kit.`);
  }
  async function duplicate(e: React.FormEvent) {
    e.preventDefault();
    if (!form?.id || !dup) return;
    setBusy(true);
    const h = await api<Full>(`/api/rentals/hires/${form.id}/duplicate`, "POST", dup).catch(offline);
    setBusy(false);
    if (h) { setDup(null); loaded(h); reload(); setFilter("quote"); }
  }
  // Sub-hires save straight away; the hire's shortages are worked out again after each change
  async function refreshSubs() {
    if (!form?.id) return;
    const h = await api<Full>(`/api/rentals/hires/${form.id}`);
    if (h) { setFull(h); setShorts(h.shortages); }
  }
  async function addSub(e: React.FormEvent) {
    e.preventDefault();
    if (!form?.id || !subForm) return;
    if (await api(`/api/rentals/hires/${form.id}/subhires`, "POST", { productId: subForm.productId || null, description: subForm.productId ? undefined : "Sub-hire", quantity: subForm.quantity, supplierName: subForm.supplierName, cost: subForm.cost, ...(subForm.sectionId ? { sectionId: subForm.sectionId } : {}) })) { setSubForm(null); refreshSubs(); }
  }
  async function subShort() {
    if (!form?.id) return;
    for (const s of shorts) await api(`/api/rentals/hires/${form.id}/subhires`, "POST", { productId: s.productId, quantity: s.short });
    refreshSubs();
  }
  async function subStatus(sh: SubHire, status: string) { if (await api(`/api/rentals/subhires/${sh.id}`, "PATCH", { status })) refreshSubs(); }
  async function subSection(sh: SubHire, sectionId: string) { if (await api(`/api/rentals/subhires/${sh.id}`, "PATCH", { sectionId: sectionId || null })) refreshSubs(); }
  async function subRemove(sh: SubHire) {
    if (!(await confirmDialog(`Remove the sub-hire of ${sh.quantity} × ${sh.product?.name ?? sh.description}?`, { confirmLabel: "Remove" }))) return;
    if (await api(`/api/rentals/subhires/${sh.id}`, "DELETE")) refreshSubs();
  }
  async function remove() {
    if (!form?.id) return;
    if (!(await confirmDialog(`Delete ${form.title}? This can't be undone.`, { danger: true, confirmLabel: "Delete" }))) return;
    if (await api(`/api/rentals/hires/${form.id}`, "DELETE")) { setForm(null); reload(); }
  }

  const closed = form && ["returned", "cancelled"].includes(form.status);
  // Sections saved on the hire (crew jobs and sub-hires can be put in one)
  const savedSections = form ? form.sections.filter((x): x is SecForm & { id: number } => x.id != null).map(x => ({ id: x.id, name: x.name })) : [];
  const setCharge = (i: number, k: "description" | "quantity" | "unitPrice" | "unitCost", v: string) => patchCharge(i, { [k]: v });
  const patchCharge = (i: number, p: Partial<Charge>) => setForm({ ...form!, charges: form!.charges.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const set = (k: keyof Form) => ({ value: form![k] as string, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form!, [k]: e.target.value }) });

  return (
    <>
      <RentalsHeader space={space} title="Hires" line={`${data.hires.filter(h => h.status === "out").length} out · ${data.hires.filter(h => h.status === "confirmed").length} confirmed · ${data.hires.filter(h => h.status === "quote").length} quotes`}>
        <span className="relative">
          <button type="button" style={btnSolid} aria-expanded={picking} onClick={() => setPicking(!picking)}>+ New quote</button>
          {picking && (
            <span role="menu" aria-label="What kind of quote" className="absolute right-0 mt-1 z-20 flex flex-col w-72 text-left" style={{ ...card, padding: 6, boxShadow: "0 6px 20px rgba(0,0,0,0.15)" }}>
              {([["hire", false, "Kit hire", "Kit from our stock, with crew if it needs it"], ["hire", true, "Event quote", "Kit hire split into sections, each with its own price"], ["crew", false, "Crew job", "Crew only, day by day: no kit"]] as const).map(([k, ev, t, d]) => (
                <button key={t} type="button" role="menuitem" disabled={k === "hire" && !products.length} className="text-left px-3 py-2 flex flex-col hover:opacity-80 disabled:opacity-50" style={{ borderRadius: 6 }}
                  onClick={() => { setPicking(false); setForm(fresh(ev, k)); setFull(null); setShorts([]); }}>
                  <span className="font-semibold text-sm">{t}</span><span className="text-xs" style={muted}>{k === "hire" && !products.length ? "Add kit first" : d}</span>
                </button>))}
            </span>
          )}
        </span>
      </RentalsHeader>
      <div className="px-4 sm:px-10 pt-6 pb-10 grid gap-6 xl:grid-cols-5 items-start">
        {/* The quote builder takes the full width while a hire is open (8 Dec 2026); the list comes back with "← All hires" */}
        <section style={card} className={`xl:col-span-5 flex-col gap-3 min-w-0 ${form ? "hidden" : "flex"}`} aria-label="Hires">
          <div className="flex flex-wrap gap-1.5">{FILTERS.map(([k, l]) => <Chip key={k} on={filter === k} onClick={() => setFilter(k)}>{k === "pricing" && toPrice.length ? `${l} (${toPrice.length}${lateCount ? `, ${lateCount} late` : ""})` : l}</Chip>)}</div>
          {!products.length && <p className="text-sm" style={muted}>Add kit first, then hire it out. Crew jobs need no kit.</p>}
          {shown.length === 0 && (products.length > 0 || data.hires.length > 0) && <p className="text-sm" style={muted}>{filter === "live" ? "Nothing confirmed or out. Quotes are under Quotes." : "None here."}</p>}
          <ul className="flex flex-col">
            {shown.map(h => (
              <li key={h.id}>
                <button type="button" onClick={() => open(h.id)} className="w-full text-left py-3 flex flex-col gap-1" style={{ borderBottom: "1px solid var(--tws-line)", background: form?.id === h.id ? "var(--tws-accent-light)" : undefined }}>
                  <span className="flex justify-between gap-2 items-center">
                    <span className="font-semibold min-w-0 truncate">{h.number} · {h.title}</span>
                    <span className="text-[11px] font-bold px-2 py-0.5 shrink-0" style={HIRE_TONE[h.status]}>{hireLabel(h)}</span>
                  </span>
                  <span className="text-xs" style={muted}>{h.kind === "crew" ? "Crew job · " : ""}{h.sections ? `Event · ${h.sections} section${h.sections === 1 ? "" : "s"} · ` : ""}{day(h.outDate)} – {day(h.returnDate)} · {h.kind === "crew" ? "" : `${h.items} item${h.items === 1 ? "" : "s"}`}{h.clientName ? ` · ${h.clientName}` : ""}{h.production ? ` · ${h.production.name}` : ""}{h.net ? ` · ${gbp(h.net)} + VAT` : ""}{h.invoice ? " · invoiced" : ""}</span>
                  {(h.source || pricingOverdue(h)) && <span className="flex gap-1.5 flex-wrap">
                    {h.source && <span className="text-[11px] font-bold px-2 py-0.5" style={{ background: "var(--tws-accent-light)", color: "var(--tws-accent-ink)" }}>{SOURCE_LABEL.website}</span>}
                    {h.source === "friday_email" && <span className="text-[11px] font-bold px-2 py-0.5" style={{ background: "var(--tws-accent-light)", color: "var(--tws-accent-ink)" }}>{SOURCE_LABEL.friday_email}</span>}
                    {pricingOverdue(h) && <span className="text-[11px] font-bold px-2 py-0.5" style={{ background: "var(--tws-bad-bg, #fee2e2)", color: "var(--tws-bad-ink)" }}>Overdue: price it (due {fmtDate(pricingDue(h.requestedAt!).toISOString())})</span>}
                  </span>}
                  {h.kind === "crew" && ["confirmed", "out"].includes(h.status) && h.fees && !h.fees.paid && <span className="text-[11px] font-bold self-start px-2 py-0.5" style={{ background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }}>{h.fees.net == null ? "Fees to flag to Finance" : "Fees not paid yet"}</span>}
                  {h.kind === "crew" && h.status === "returned" && !h.invoiceFlagged && !h.invoice && (h.fees?.net == null || (h.net ?? 0) - h.fees.net > 0.005) && <span className="text-[11px] font-bold self-start px-2 py-0.5" style={{ background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }}>Done: flag it ready to invoice</span>}
                  {(h.status === "quote" && (h.acceptedAt || h.requestedAt)) && <span className="text-[11px] font-bold self-start px-2 py-0.5" style={{ background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }}>{h.acceptedAt ? `Accepted by ${h.acceptedBy ?? "the client"}${h.acceptedVersion ? ` (v${h.acceptedVersion})` : ""}: confirm it` : "Requested by the client: price it"}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>

        {form ? (
          <form onSubmit={e => { e.preventDefault(); save(); }} style={{ ...card, borderTop: "6px solid var(--tws-accent)" }} className="xl:col-span-5 flex flex-col gap-4 min-w-0" aria-label={form.id ? (form.kind === "crew" ? "Crew job" : "Hire") : form.kind === "crew" ? "New crew job" : "New hire"}>
            <button type="button" className="self-start text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setForm(null)}>← All hires</button>
            <div className="flex justify-between items-start gap-3 flex-wrap">
              <h2 style={h2}>{form.id ? (data.hires.find(h => h.id === form.id)?.number ?? "Hire") + " · " + form.title : form.kind === "crew" ? "New crew job quote" : form.sections.length ? "New event quote" : "New hire"}</h2>
              {form.id && <span className="text-[11px] font-bold px-2 py-1" style={HIRE_TONE[form.status]}>{hireLabel(form)}</span>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><label style={lbl} htmlFor="h-title">{form.kind === "crew" ? "Name of the job" : "Name of the hire"}</label><input id="h-title" style={input} required maxLength={160} {...set("title")} placeholder={form.kind === "crew" ? "e.g. Wembley crew load in" : form.sections.length ? "e.g. Awards dinner, Birmingham ICC" : "e.g. Lighting for the Lowry gala"} /></div>
              <div><label style={lbl} htmlFor="h-clientco">Client company <span className="font-normal">(their client logins see this hire)</span></label>
                <SearchSelect id="h-clientco" style={input} value={form.clientId} placeholder="Type a client's name" noneLabel="Not one of our clients yet" addLabel="new client" onAdd={async t => {
                  const c = await addClient(t); if (!c) return;
                  setData(d => ({ ...d, clients: [...(d.clients ?? []), { ...c, creditTerms: c.creditTerms ?? null } as unknown as NonNullable<typeof d.clients>[number]] }));
                  setForm(f => (f ? { ...f, clientId: String(c.id), clientName: c.name, clientEmail: c.billingEmail && !f.clientEmail ? c.billingEmail : f.clientEmail, clientAddress: clientAddressText(c) || f.clientAddress } : f));
                }} options={(data.clients ?? []).map(c => ({ value: String(c.id), label: c.name }))} onChange={v => { const c = (data.clients ?? []).find(x => String(x.id) === v); setForm({ ...form, clientId: v, clientName: c ? c.name : form.clientName, clientEmail: c?.billingEmail && !form.clientEmail ? c.billingEmail : form.clientEmail, clientAddress: c ? clientAddressText(c) || form.clientAddress : form.clientAddress }); }} /></div>
              {/* Crew job fees before the job (12 Dec 2026): from the client's credit terms, or set for this job */}
              {form.kind === "crew" && (() => { const c = (data.clients ?? []).find(x => String(x.id) === form.clientId); const theirs = c ? (c.creditTerms === "account" ? "on account: invoice after the job" : "pay before the job") : "not one of our clients yet: pay before the job";
                return <div><label style={lbl} htmlFor="h-fees">When the fees are invoiced</label>
                  <select id="h-fees" style={input} {...set("feesFirst")}><option value="">As the client&apos;s terms ({theirs})</option><option value="yes">Before the job, this time</option><option value="no">After the job, this time</option></select></div>; })()}
              <div><label style={lbl} htmlFor="h-client">Client name (on the quote)</label><input id="h-client" style={input} maxLength={160} {...set("clientName")} /></div>
              <div><label style={lbl} htmlFor="h-email">Client email</label><input id="h-email" type="email" style={input} maxLength={160} {...set("clientEmail")} /></div>
              {/* The client's billing address on the quote (8 Dec 2026): from the client company, changed here if need be */}
              <div className="sm:col-span-2"><label style={lbl} htmlFor="h-caddr">Client billing address <span className="font-normal">(on the quote)</span></label>
                <textarea id="h-caddr" style={input} rows={Math.min(7, Math.max(2, (form.clientAddress || "").split("\n").length))} maxLength={500} {...set("clientAddress")} placeholder="Fills in from the client company, or type it" /></div>
              {form.kind === "crew" ? (
                <p className="sm:col-span-2 text-sm self-end" style={muted}>{(() => { const sp = crewSpan(form); return sp.outDate === sp.returnDate ? `On ${day(sp.outDate)}` : `${day(sp.outDate)} – ${day(sp.returnDate)}`; })()}: from its crew days below.</p>
              ) : (<>
              <div><label style={lbl} htmlFor="h-out">Goes out</label><input id="h-out" type="date" style={input} required {...set("outDate")} /></div>
              <div><label style={lbl} htmlFor="h-back">Comes back</label><input id="h-back" type="date" style={input} required min={form.outDate} {...set("returnDate")} /></div>
              </>)}
              {/* Venue / site: every quote (kit hires too, 17 Dec 2026, Toby: "no option to put a venue on for kit rental quote") */}
              <div className="sm:col-span-2 flex flex-col gap-1.5"><label style={lbl} htmlFor="h-to">Venue / site <span className="font-normal">(on the quote)</span></label>
                {venues?.length !== 0 && <VenuePicker ariaLabel="Pick a venue from Venues" style={input} venues={venues ?? []} value={null} placeholder={venues ? "Pick from Venues: type a name or town" : "Loading venues…"} addLabel="new venue" onAdd={async t => {
                  const nv = await addVenue(t); if (!nv) return;
                  setVenues(vs => [...(vs ?? []), nv]);
                  setForm(f => (f ? { ...f, deliveryTo: venueText(nv) } : f));
                }} onPick={async v => {
                  if (!v) return;
                  // The full record has the drop-off (loading) address, used when there's no address on file
                  const full: VenueAddr | null = await fetch(`/api/venues/${v.id}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
                  setForm(f => (f ? { ...f, deliveryTo: venueText(full ?? v) } : f));
                }} />}
                <textarea id="h-to" style={input} rows={Math.min(7, Math.max(2, (form.deliveryTo || "").split("\n").length))} maxLength={500} {...set("deliveryTo")} placeholder={form.kind === "crew" ? "Where the crew work, or pick one above" : "Where the kit is going, or pick one above"} /></div>
              <div className="sm:col-span-2"><label style={lbl} htmlFor="h-prod">For a PSG production (optional)</label>
                <select id="h-prod" style={input} {...set("productionId")}><option value="">None: outside hire</option>{productions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            </div>
            {form.kind !== "crew" && <p className="text-sm" style={muted}>{days ? `${days} day${days === 1 ? "" : "s"} away, counting the day it goes and the day it\u2019s back.` : "The kit can\u2019t come back before it goes out."}</p>}

            <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
              {form.kind !== "crew" && <><div><label style={lbl} htmlFor="h-basis">Charge by</label>
                <select id="h-basis" style={input} {...set("rateBasis")}>
                  {form.rateBasis === "" && <option value="">Weeks, then days</option>}
                  <option value="week">Week rate</option><option value="day">Day rate</option></select></div>
              {form.rateBasis === "week"
                ? <div><label style={lbl} htmlFor="h-weeks">Weeks charged</label><input id="h-weeks" style={input} inputMode="decimal" placeholder={String(weeksFor(charged))} {...set("chargeWeeks")} /></div>
                : <div><label style={lbl} htmlFor="h-days">Days charged</label><input id="h-days" style={input} inputMode="decimal" placeholder={String(days || "")} {...set("chargeDays")} /></div>}
              <div><label style={lbl} htmlFor="h-disc">Hire discount %</label><input id="h-disc" style={input} inputMode="decimal" placeholder="0" {...set("discountPct")} /></div></>}
              {/* A deal price (17 Dec 2026, Toby: "a deal price"): the whole hire for this, before VAT; blank = the worked-out price */}
              <div><label style={lbl} htmlFor="h-deal">Deal price £ <span className="font-normal">(before VAT)</span></label><input id="h-deal" style={input} inputMode="decimal" placeholder={totals ? (totals.listNet).toFixed(2) : ""} {...set("dealPrice")} /></div>
              <div><label style={lbl} htmlFor="h-vat">VAT %</label><input id="h-vat" style={input} inputMode="decimal" {...set("vatRate")} /></div>
              <div><label style={lbl} htmlFor="h-valid">Quote valid until</label><input id="h-valid" type="date" style={input} {...set("validUntil")} /></div>
            </div>
            {form.kind !== "crew" && <p className="text-xs" style={muted}>{form.rateBasis === "week" ? "Each line costs its week rate for each week charged (a line with no week rate uses its day rate for each day)."
              : form.rateBasis === "day" ? "Each line costs its day rate for each day charged (a line with no day rate uses its week rate for each week)."
              : "Each line costs its day rate for each day charged; with a week rate, every full week costs the week rate. Pick Week rate or Day rate to charge like Flex."} A line can switch between week and day on its own. Type a price in “£ each” to use your own price for the whole hire instead.</p>}
            {form.kind === "crew" ? null : form.sections.length ? (
              <SectionsEditor S={S} hireId={form.id} closed={!!closed} hire={hireWin} products={products} packages={packages} free={free}
                sections={form.sections} lines={form.lines} charges={form.charges} crewCharges={crewCharges} groups={totals?.groups ?? []} crewRates={crewRates} capOf={capOf}
                onChange={p => setForm({ ...form, ...p })} />
            ) : (<>
              <fieldset disabled={!!closed} className="contents">
                <LineEditor products={products} packages={packages} lines={form.lines} free={closed ? null : free} pricing={{ days: charged, weeks: weeksCharged, basis: form.rateBasis || null }} onChange={lines => setForm({ ...form, lines })} label="Kit on this hire" accessories />
              </fieldset>
              {!closed && <button type="button" className="self-start text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }}
                onClick={() => setForm({ ...form, sections: [blankSection("Main")], lines: form.lines.map(l => ({ ...l, section: 0 })), charges: form.charges.map(c => ({ ...c, section: 0 })) })}>
                Split into sections (event quote)</button>}
            </>)}
            {shorts.length > 0 && (
              <div role="status" className="px-3 py-2 text-sm" style={{ background: "var(--tws-warn-bg)", border: "1px solid var(--tws-warn-line)", color: "var(--tws-warn-ink)" }}>
                <strong>Short for these dates:</strong> {shorts.map(s => `${s.name} (${s.short} more than the ${s.free} free)`).join("; ")}. Sub-hire the rest, or change the dates.
                {form.id && <button type="button" className="ml-2 font-semibold underline" onClick={subShort}>Sub-hire what&apos;s short</button>}
              </div>
            )}
            {form.id && form.kind !== "crew" && (
              <div className="flex flex-col gap-2" aria-label="Sub-hires">
                <span className="text-sm font-semibold">Sub-hires <span className="font-normal" style={muted}>· kit hired in from elsewhere to cover what we&apos;re short of</span></span>
                {(full?.subHires ?? []).map(sh => (
                  <div key={sh.id} className="flex gap-2 items-center flex-wrap text-sm">
                    <span className="flex-1 min-w-[160px]"><strong>{sh.quantity} × {sh.product?.name ?? sh.description}</strong>{sh.supplierName ? ` from ${sh.supplierName}` : ""}{sh.cost != null ? ` · costs us ${gbp(sh.cost)}` : ""}</span>
                    <select aria-label="Sub-hire status" style={{ ...input, width: "auto", padding: "4px 6px" }} value={sh.status} onChange={e => subStatus(sh, e.target.value)}>
                      {Object.entries(SUB_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                    {savedSections.length > 0 && <select aria-label="Sub-hire section" style={{ ...input, width: "auto", padding: "4px 6px" }} value={sh.sectionId ?? ""} onChange={e => subSection(sh, e.target.value)}>
                      <option value="">No section</option>{savedSections.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
                    {!["quote", "cancelled"].includes(form.status) && sh.cost != null && <FinanceFlag small hireId={form.id!} flag={sh.financeFlag} body={{ kind: "subhire", subHireId: sh.id }} label="Ready to pay" now={sh.cost} onChange={refreshSubs} />}
                    {sh.financeFlag?.status !== "done" && <button type="button" className="text-xs font-semibold" style={{ color: "var(--tws-bad-ink)" }} onClick={() => subRemove(sh)}>Remove</button>}
                  </div>
                ))}
                {subForm ? (
                  <div className="flex gap-2 items-end flex-wrap p-3" style={{ background: "var(--tws-tint)" }}>
                    <div><label style={lbl} htmlFor="sh-p">Product</label><select id="sh-p" style={{ ...input, width: "auto" }} value={subForm.productId} onChange={e => setSubForm({ ...subForm, productId: e.target.value })}>
                      {[...new Set(form.lines.map(l => l.productId))].map(id => <option key={id} value={id}>{products.find(p => p.id === id)?.name}</option>)}</select></div>
                    <div><label style={lbl} htmlFor="sh-q">How many</label><input id="sh-q" style={{ ...input, width: 70 }} inputMode="numeric" value={subForm.quantity} onChange={e => setSubForm({ ...subForm, quantity: e.target.value })} /></div>
                    <div><label style={lbl} htmlFor="sh-s">From</label><input id="sh-s" style={{ ...input, width: 180 }} maxLength={120} value={subForm.supplierName} onChange={e => setSubForm({ ...subForm, supplierName: e.target.value })} placeholder="Supplier" /></div>
                    {savedSections.length > 0 && <div><label style={lbl} htmlFor="sh-sec">Section</label><select id="sh-sec" style={{ ...input, width: "auto" }} value={subForm.sectionId} onChange={e => setSubForm({ ...subForm, sectionId: e.target.value })}>
                      <option value="">No section</option>{savedSections.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>}
                    <div><label style={lbl} htmlFor="sh-c">Costs us £</label><input id="sh-c" style={{ ...input, width: 100 }} inputMode="decimal" value={subForm.cost} onChange={e => setSubForm({ ...subForm, cost: e.target.value })} /></div>
                    <button type="button" style={btnSolid} onClick={addSub}>Add</button><button type="button" style={btnLine} onClick={() => setSubForm(null)}>Cancel</button>
                  </div>
                ) : form.lines.length > 0 && <button type="button" className="self-start text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setSubForm({ productId: String(form.lines[0].productId), quantity: "1", supplierName: "", cost: "", sectionId: "" })}>+ Add a sub-hire</button>}
              </div>
            )}
            {form.id && (full?.photos?.length ?? 0) > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold">Damage photos <span className="font-normal" style={muted}>· taken when it came back (add more on Warehouse or Repairs)</span></span>
                <DamagePhotos photos={full!.photos} showUnit canAdd={false} onChange={refreshSubs} />
              </div>
            )}
            {!form.sections.length && <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">{form.kind === "crew" ? "Crew, day by day" : "Other charges"}</span>
              {form.kind === "crew" && <p className="text-xs" style={muted}>Like Flex: a heading for each day with its start and finish, and each role under it (the hours come from the times). By the hour charges every hour, with no break taken off.</p>}
              {form.kind === "crew" && <CrewDays charges={form.charges} rates={crewRates} firstDay={form.outDate} capOf={capOf} onChange={charges => setForm({ ...form, charges })} />}
              {form.kind === "crew" && form.charges.some(c => !c.crew) && <span className="text-sm font-semibold mt-2">Travel and other charges</span>}
              {form.charges.map((c, i) => c.travel ? (
                <div key={i} className="flex gap-2 items-center flex-wrap" role="group" aria-label="Travel">
                  <span className="text-xs font-bold px-1.5 py-0.5" style={{ background: "var(--tws-tint)" }}>Travel</span>
                  <input aria-label="Travel note" style={{ ...input, flex: 1, minWidth: 160 }} placeholder="e.g. Van, Stoke to Wembley and back" value={c.travel.note} onChange={e => patchCharge(i, { travel: { note: e.target.value } })} />
                  <label className="flex items-center gap-1 text-xs" style={muted}>miles<input aria-label="Travel miles" style={{ ...input, width: 70 }} inputMode="decimal" value={c.quantity} onChange={e => setCharge(i, "quantity", e.target.value)} /></label>
                  <label className="flex items-center gap-1 text-xs" style={muted}>£ a mile<input aria-label="Travel charge a mile" style={{ ...input, width: 64 }} inputMode="decimal" value={c.unitPrice} onChange={e => setCharge(i, "unitPrice", e.target.value)} /></label>
                  <label className="flex items-center gap-1 text-xs" style={muted}>costs us a mile<input aria-label="Travel cost a mile" style={{ ...input, width: 64 }} inputMode="decimal" placeholder="0" value={c.unitCost} onChange={e => setCharge(i, "unitCost", e.target.value)} /></label>
                  <span className="ml-auto text-sm font-bold w-20 text-right">{gbp((Number(c.quantity) || 0) * (Number(c.unitPrice) || 0))}</span>
                  <button type="button" onClick={() => setForm({ ...form, charges: form.charges.filter((_, j) => j !== i) })} title="Remove this line" aria-label="Remove travel" className="text-sm font-bold px-1" style={{ color: "var(--tws-bad-ink)" }}>✕</button>
                </div>
              ) : c.crew ? (form.kind === "crew" ? null : (
                <CrewLineRow key={i} c={c} rates={crewRates} cap={capOf(c)} listId={`crew-roles-h-${i}`} onChange={p => patchCharge(i, p)} onRemove={() => setForm({ ...form, charges: form.charges.filter((_, j) => j !== i) })} />
              )) : (
                <div key={i} className="flex gap-2 items-center flex-wrap">
                  <input aria-label="Charge description" style={{ ...input, flex: 1, minWidth: 160 }} placeholder="e.g. Delivery and collection, Technician day" value={c.description} onChange={e => setCharge(i, "description", e.target.value)} />
                  <input aria-label="Charge quantity" style={{ ...input, width: 64 }} inputMode="decimal" value={c.quantity} onChange={e => setCharge(i, "quantity", e.target.value)} />
                  <label className="flex items-center gap-1 text-xs" style={muted}>£ each<input aria-label="Charge price each" style={{ ...input, width: 90 }} inputMode="decimal" value={c.unitPrice} onChange={e => setCharge(i, "unitPrice", e.target.value)} /></label>
                  <label className="flex items-center gap-1 text-xs" style={muted}>costs us<input aria-label="Charge cost each" style={{ ...input, width: 84 }} inputMode="decimal" placeholder="0" value={c.unitCost} onChange={e => setCharge(i, "unitCost", e.target.value)} /></label>
                  <span className="text-sm font-bold w-20 text-right">{gbp((Number(c.quantity) || 0) * (Number(c.unitPrice) || 0))}</span>
                  <button type="button" onClick={() => setForm({ ...form, charges: form.charges.filter((_, j) => j !== i) })} className="text-xs font-semibold px-1" style={{ color: "var(--tws-bad-ink)" }}>Remove</button>
                </div>
              ))}
              {crewCharges.map((c, i) => (
                <div key={`crew${i}`} className="flex gap-2 items-center flex-wrap text-sm">
                  <span className="flex-1 min-w-[160px]">{c.description} <span style={muted}>· {c.note ?? (c.crewRole ? "quoted crew, now a crew job below" : "from the crew booked below")}</span></span>
                  <span>{c.quantity} × {gbp(c.unitPrice)}</span><span className="font-bold w-20 text-right">{gbp(c.quantity * c.unitPrice)}</span>
                </div>
              ))}
              <div className="flex gap-4 flex-wrap">
                {form.kind !== "crew" && <button type="button" className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => { const last = [...form.charges].reverse().find(x => x.crew)?.crew; setForm({ ...form, charges: [...form.charges, blankCrewLine(null, form.kind === "crew" && !last ? todayIso() : "", last)] }); }}>+ Add crew</button>}
                {form.kind === "crew" && <button type="button" className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setForm({ ...form, charges: [...form.charges, { description: "", quantity: "", unitPrice: String(MILE_RATE), unitCost: String(MILE_RATE), section: null, travel: { note: "" } }] })}>+ Add travel (by the mile)</button>}
                <button type="button" className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setForm({ ...form, charges: [...form.charges, { description: "", quantity: "1", unitPrice: "", unitCost: "", section: null }] })}>{form.kind === "crew" ? "+ Add another charge" : "+ Add a charge (transport, damage…)"}</button>
              </div>
            </div>}
            {form.id && <CrewJobs key={form.id} hireId={form.id} defaultDate={form.outDate} sections={savedSections} onChange={refreshSubs} />}
            {form.id && <HireCosts key={`costs${form.id}`} hireId={form.id} status={form.status} defaultDate={form.outDate} sections={savedSections} onChange={refreshSubs} />}

            {totals && (
              <dl className="self-end w-full max-w-xs text-sm flex flex-col gap-1" aria-label="Totals">
                {[form.kind === "crew" && !totals.kit ? null : ["Kit", totals.kit + totals.lineDiscounts], totals.lineDiscounts ? ["Line discounts", -totals.lineDiscounts] : null, totals.hireDiscount ? [`Hire discount (${form.discountPct}%)`, -totals.hireDiscount] : null, totals.charges ? [form.kind === "crew" ? "Crew and charges" : "Other charges", totals.charges] : null, totals.hasDeal ? ["Worked-out price", totals.listNet] : null, totals.hasDeal ? ["Deal price", totals.deal] : null, ["Subtotal", totals.net], [`VAT (${form.vatRate || 0}%)`, totals.vat]]
                  .filter((r): r is [string, number] => !!r).map(([k, v]) => <div key={k} className="flex justify-between"><dt style={muted}>{k}</dt><dd>{gbp(v)}</dd></div>)}
                <div className="flex justify-between pt-1 font-extrabold text-base" style={{ borderTop: "2px solid var(--tws-char)" }}><dt>Total</dt><dd>{gbp(totals.gross)}</dd></div>
                <div className="flex justify-between pt-2" style={muted}><dt>Costs us <span className="text-xs">(charges, crew, sub-hires, travel and stay)</span></dt><dd>{gbp(totals.cost)}</dd></div>
                <div className="flex justify-between font-bold"><dt>Margin</dt><dd>{marginText(totals)}</dd></div>
              </dl>
            )}
            {totals && form.sections.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" aria-label="By section">
                  <thead><tr>{["Section", "Total", "Costs us", "Margin", "Weight"].map((h, i) => <th key={h} className="py-1.5 px-2 font-semibold text-xs" style={{ ...muted, textAlign: i ? "right" : "left", borderBottom: "2px solid var(--tws-line)" }}>{h}</th>)}</tr></thead>
                  <tbody>{totals.groups.map(g => (
                    <tr key={g.sectionId ?? "none"} style={{ borderBottom: "1px solid var(--tws-line)" }}>
                      <td className="py-1.5 px-2">{g.sectionId == null ? <span style={muted}>Not in a section</span> : form.sections[g.sectionId]?.name || `Section ${g.sectionId + 1}`}</td>
                      <td className="py-1.5 px-2 text-right">{gbp(g.net)}</td><td className="py-1.5 px-2 text-right">{gbp(g.cost)}</td>
                      <td className="py-1.5 px-2 text-right font-semibold">{marginText(g)}</td><td className="py-1.5 px-2 text-right">{g.weightKg ? kg(g.weightKg) : "—"}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            )}

            <details className="flex flex-col gap-3" open={!!(form.paymentTerms || form.customerPo || form.flexNumber || form.delivery || form.terms || form.pdfDetail !== "lines")}>
              <summary className="text-sm font-semibold cursor-pointer">{form.kind === "crew" ? "On the quote: terms, PO" : "On the quote: terms, delivery, PO"}</summary>
              <div className="grid gap-3 sm:grid-cols-2 mt-3">
                <div><label style={lbl} htmlFor="h-pay">Payment terms</label><input id="h-pay" style={input} list="h-pay-list" maxLength={80} {...set("paymentTerms")} />
                  <datalist id="h-pay-list"><option value="Due on receipt" /><option value="In advance" /><option value="On collection" /><option value="30 days" /><option value="14 days" /><option value="50 / 50" /></datalist></div>
                {form.sections.length > 0 && <div className="sm:col-span-2"><label style={lbl} htmlFor="h-pdf">On the PDF</label>
                  <select id="h-pdf" style={input} {...set("pdfDetail")}><option value="lines">Every line, with a subtotal for each section</option><option value="sections">One price for each section (the lines stay here)</option></select></div>}
                <div><label style={lbl} htmlFor="h-po">Client&apos;s PO number</label><input id="h-po" style={input} maxLength={80} {...set("customerPo")} /></div>
                <div><label style={lbl} htmlFor="h-flex">Flex job no. (blank = this hire&apos;s Hub number)</label><input id="h-flex" style={input} maxLength={20} placeholder="e.g. 26-3300" {...set("flexNumber")} /></div>
                {form.kind === "crew" ? null : <>
                <div><label style={lbl} htmlFor="h-del">Delivery</label>
                  <select id="h-del" style={input} {...set("delivery")}><option value="">Not set</option><option value="collection">Client collects</option><option value="delivery">We deliver</option></select></div>
                {/* "Deliver to" is the Venue / site box near the top (17 Dec 2026) */}</>}
                <div className="sm:col-span-2"><label style={lbl} htmlFor="h-terms">Terms on the PDF</label><textarea id="h-terms" style={input} rows={3} maxLength={4000} {...set("terms")} placeholder="e.g. Kit is the hirer's responsibility from collection until it's back with us. Damage and losses are charged at replacement cost." /></div>
              </div>
            </details>
            {onOffer.length > 0 && form && (
              <div className="flex gap-3 flex-wrap items-center text-sm p-3" style={{ background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }} aria-label="Weekly offer">
                <span className="flex-1 min-w-[220px]">On this week&apos;s offer for these dates: {[...new Set(onOffer.map(l => l.productId))].map(id => `${products.find(p => p.id === id)?.name ?? "kit"} (${offerPcts.pcts[id]}% off)`).join(", ")}.</span>
                <button type="button" style={btnLine} onClick={() => setForm({ ...form, lines: form.lines.map(l => (offerPcts.pcts[l.productId] ? { ...l, discountPct: offerPcts.pcts[l.productId] } : l)) })}>Apply offer prices</button>
              </div>
            )}
            <div><label style={lbl} htmlFor="h-notes">Notes (just for us, never on the PDF)</label><textarea id="h-notes" style={input} rows={3} maxLength={4000} {...set("notes")} /></div>

            {form.id && row?.source && (
              <div className="flex flex-col gap-2 text-sm p-3" style={{ background: "var(--tws-accent-light)", border: pricingOverdue(row) ? "2px solid var(--tws-bad-ink)" : undefined }} aria-label="Website request">
                <div className="flex gap-2 flex-wrap items-baseline">
                  <strong>{row.source === "friday_email" ? "From the website, via the Friday offers email" : "From the website"}</strong>
                  {row.requestedAt && <span style={muted}>sent {fmtDate(row.requestedAt)}{needsPricing(row) ? ` · price it by ${fmtDate(pricingDue(row.requestedAt).toISOString())}` : ""}</span>}
                  {pricingOverdue(row) && <span className="font-bold" style={{ color: "var(--tws-bad-ink)" }}>Overdue</span>}
                </div>
                <span>{[row.clientEmail, row.contactPhone, row.offersOptIn ? "wants the Friday offers" : null].filter(Boolean).join(" · ")}</span>
                <span style={muted}>Their details, the guide price they saw and their notes are in Notes below. Check the kit is free, add delivery and anything else, set the final price on each line, then send it. They accept with one click on the link, and the hire is confirmed if the kit is still free.</span>
                {form.status === "quote" && (
                  <div className="flex gap-2 items-end flex-wrap">
                    <div className="flex-1 min-w-[220px]"><label style={lbl} htmlFor="h-final-to">Send the final price to</label><input id="h-final-to" type="email" style={input} value={finalTo ?? row.clientEmail ?? ""} onChange={e => setFinalTo(e.target.value)} /></div>
                    <button type="button" disabled={busy} style={btnSolid} onClick={sendFinal}>{row.quoteSentAt ? "Send the final price again" : "Send final price"}</button>
                  </div>
                )}
                {row.quoteToken && row.quoteSentAt && <span>Their link: <a href={`/hire-quote/${row.quoteToken}`} target="_blank" rel="noreferrer" className="font-semibold" style={{ color: "var(--tws-accent-ink)" }}>open the client&apos;s page</a>{row.acceptedAt ? ` · accepted by ${row.acceptedBy ?? "the client"}` : ""}</span>}
              </div>
            )}

            {form.id && (
              <div className="flex gap-x-4 gap-y-2 flex-wrap items-center text-sm p-3" style={{ background: "var(--tws-tint)" }}>
                {["confirmed", "out"].includes(form.status) && <a href={`/spaces/${space.slug}/warehouse?hire=${form.id}&mode=${form.status === "out" ? "in" : "out"}`} className="font-semibold" style={{ color: "var(--tws-accent-ink)" }}>{form.status === "out" ? "Check in on Warehouse" : "Prep on Warehouse"}</a>}
                <button type="button" disabled={busy} className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => pdf(true)}>Preview PDF</button>
                <button type="button" disabled={busy} className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => pdf(false)}>Download {form.status === "quote" ? "quote" : "confirmation"} PDF</button>
                {form.status === "quote" && (!full?.versions?.some(v => v.sentAt) || full.quoteChanged || backTo != null
                  ? <button type="button" disabled={busy} className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => keepVersion(true)}>
                      {full?.versions?.some(v => v.sentAt) ? `Mark changed quote as sent (v${(full.versions[0]?.number ?? 0) + (full.quoteChanged || backTo != null ? 1 : 0)})` : "Mark quote as sent"}</button>
                  : <span style={muted}>v{full.versions.find(v => v.sentAt)!.number} sent {fmtDate(full.versions.find(v => v.sentAt)!.sentAt!)}</span>)}
                <button type="button" disabled={busy} className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setDup({ title: `${form.title} (copy)`, outDate: form.outDate })}>Duplicate</button>
                {full?.crewPlans?.[0]
                  ? <a href={`/spaces/${space.slug}/crew/bookings/${full.crewPlans[0].id}`} className="font-semibold" style={{ color: "var(--tws-accent-ink)" }}>Crew booking ({BOOKING_STATUS[full.crewPlans[0].status] ?? full.crewPlans[0].status})</a>
                  : form.status === "quote" && form.charges.some(c => c.crew) && <button type="button" disabled={busy} className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={toBookings}>Send to Crew bookings</button>}
                {["confirmed", "out", "returned"].includes(form.status) && (full?.invoice && !full.financeFlags?.length
                  // Hires invoiced before 3 Dec 2026 keep their link to the invoice raised in Finance
                  ? <a href="/finance?tab=sales" className="font-semibold" style={{ color: "var(--tws-accent-ink)" }}>Invoice in Finance ({full.invoice.status})</a>
                  : <>
                    {feesFlag && <FinanceFlag hireId={form.id} flag={feesFlag} body={{ kind: "fees" }} label={feesFirst && form.status !== "returned" ? "Flag fees to invoice (before the job)" : "Flag fees to invoice (expenses later)"} now={feesFirst && form.status === "confirmed" ? totals?.net : undefined} before={() => save()} onChange={() => { open(form.id!); reload(); }} />}
                    {!feesFlag && feesFirst && <FinanceFlag hireId={form.id} flag={null} body={{ kind: "fees" }} label="Flag fees to invoice (before the job)" before={() => save()} onChange={() => { open(form.id!); reload(); }} />}
                    {/* Any crew job: the fees now, its crew expenses on a second invoice once they're all in (14 Dec 2026) */}
                    {!feesFlag && !feesFirst && !invoiceFlag && form.kind === "crew" && <FinanceFlag hireId={form.id} flag={null} body={{ kind: "fees" }} label="Flag fees only (expenses later)" before={() => save()} onChange={() => { open(form.id!); reload(); }} />}
                    {feesFlag?.status === "done" && <span className="text-sm" style={{ color: feesFlag.paidAt ? "var(--tws-ink)" : "var(--tws-warn-ink)" }}>{feesFlag.paidAt ? `Fees paid ${fmtDate(feesFlag.paidAt)}` : "Fees not paid yet"}</span>}
                    {(!feesFirst || feesFlag?.status === "done" || form.status === "returned") && <FinanceFlag hireId={form.id} flag={invoiceFlag} body={{ kind: "invoice" }} label={feesFlag ? "Flag expenses and extras to invoice" : "Flag ready to invoice"} now={totals ? (feesFlag ? Math.round((totals.net - feesFlag.netAmount) * 100) / 100 : totals.net) : undefined} before={() => save()} onChange={() => { open(form.id!); reload(); }} />}
                  </>)}
              </div>
            )}

            {form.kind === "crew" && form.status === "returned" && full && !full.invoice && !invoiceFlag && (!feesFlag || (totals && totals.net - feesFlag.netAmount > 0.005)) && <p role="status" className="px-3 py-2 text-sm" style={{ background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }}>{feesFlag
              ? <>This job is done and its fees were invoiced before it. Put any crew expenses on the client&apos;s bill, then press <strong>Flag expenses and extras to invoice</strong> above.</>
              : <>This job is done. Check its charges and crew expenses, then press <strong>Flag ready to invoice</strong> above so Finance invoice it.</>}</p>}
            {form.kind === "crew" && ["confirmed", "out"].includes(form.status) && feesFirst && !(feesFlag?.paidAt) && <p role="status" className="px-3 py-2 text-sm" style={{ background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }}>{!feesFlag ? <>The client pays before the job: press <strong>Flag fees to invoice (before the job)</strong> above.</> : feesFlag.status === "open" ? "Fees not paid yet: they're with Finance to invoice." : "Fees not paid yet: invoiced, waiting for the client to pay. Finance mark them paid."}</p>}
            {(() => { const g = gapsOf(full?.crewPlans?.[0]?.quoteGaps); return g.length ? <p role="status" className="px-3 py-2 text-sm" style={{ background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }}>The crew booking still has people on {g.map(x => `${x.role}${x.date ? ` on ${fmtDate(x.date)}` : ""}`).join(", ")}, which this quote no longer has. Release them on the booking, or put {g.length === 1 ? "it" : "them"} back here.</p> : null; })()}
            {dup && (
              <div className="flex gap-2 items-end flex-wrap p-3" style={{ background: "var(--tws-tint)" }} aria-label="Duplicate">
                <div className="flex-1 min-w-[200px]"><label style={lbl} htmlFor="dup-t">Name of the new hire</label><input id="dup-t" style={input} maxLength={160} value={dup.title} onChange={e => setDup({ ...dup, title: e.target.value })} /></div>
                <div><label style={lbl} htmlFor="dup-o">Kit goes out</label><input id="dup-o" type="date" style={input} value={dup.outDate} onChange={e => setDup({ ...dup, outDate: e.target.value })} /></div>
                <button type="button" disabled={busy || !dup.title.trim() || !dup.outDate} style={btnSolid} onClick={duplicate}>Duplicate as a new quote</button>
                <button type="button" style={btnLine} onClick={() => setDup(null)}>Cancel</button>
                <p className="w-full text-xs" style={muted}>Same client, kit, charges, sections, crew needed and terms, as saved. Its return date, section dates and crew days move with the new out date. Scans, bookings, sub-hires, Finance flags, the client&apos;s PO and quote versions stay on this one.</p>
              </div>
            )}
            {form.id && (full?.versions?.length ?? 0) > 0 && (
              <div className="flex flex-col gap-1.5" aria-label="Quote versions">
                <span className="text-sm font-semibold">Quote versions {full!.quoteChanged && form.status === "quote" && <span className="font-normal" style={{ color: "var(--tws-warn-ink)" }}>· changed since v{full!.versions[0].number}</span>}</span>
                {full!.versions.map(v => (
                  <div key={v.id} className="flex gap-x-3 gap-y-1 items-center flex-wrap text-sm">
                    <span className="font-semibold w-8">v{v.number}</span>
                    <span className="flex-1 min-w-[180px]" style={muted}>{gbp(v.netAmount)} + VAT · {v.sentAt ? `sent ${fmtDate(v.sentAt)}` : `kept ${fmtDate(v.createdAt)}`}{v.createdBy ? ` by ${v.createdBy.name}` : ""}{full!.acceptedVersion === v.number ? " · accepted by the client" : ""}</span>
                    <button type="button" className="text-xs font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => versionPdf(v.number)}>PDF</button>
                    {form.status === "quote" && <button type="button" className="text-xs font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => goBackTo(v.number)}>Go back to this</button>}
                  </div>
                ))}
                {form.status === "quote" && full!.quoteChanged && <button type="button" disabled={busy} className="self-start text-xs font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => keepVersion(false)}>Keep this as v{full!.versions[0].number + 1} without sending</button>}
              </div>
            )}
            {form.id && full?.copiedFrom && <p className="text-xs" style={muted}>Duplicated from {full.copiedFrom}.</p>}
            {backTo != null && <p role="status" className="px-3 py-2 text-sm" style={{ background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }}>Showing v{backTo}. Save to go back to it, or <button type="button" className="font-semibold underline" onClick={() => open(form.id!)}>keep the hire as it was</button>.</p>}

            <div className="flex gap-2 flex-wrap items-center">
              {!closed && <button type="submit" disabled={busy} style={btnLine}>{form.id ? "Save" : "Save as quote"}</button>}
              {form.status === "quote" && <button type="button" disabled={busy || (!form.lines.length && !form.charges.some(c => c.crew))} style={btnSolid} onClick={confirmNew}>{form.kind === "crew" ? "Confirm job" : "Confirm hire"}</button>}
              {form.status === "confirmed" && (form.kind !== "crew" || form.lines.length > 0) && <button type="button" disabled={busy} style={btnSolid} onClick={() => setStatus("out")}>Mark as out</button>}
              {["confirmed", "out"].includes(form.status) && form.kind === "crew" && !form.lines.length && <span className="text-sm" style={muted}>{form.status === "confirmed" ? "Goes to Out on its first day" : "Goes to Done after its last day"} by itself.</span>}
              {form.status === "out" && (form.kind !== "crew" || form.lines.length > 0) && <button type="button" disabled={busy} style={btnSolid} onClick={() => setStatus("returned", "Mark everything on this hire as back in?")}>Mark as returned</button>}
              {form.id && ["confirmed", "out"].includes(form.status) && <button type="button" disabled={busy} className="text-sm font-semibold px-2" style={{ color: "var(--tws-bad-ink)" }} onClick={() => setStatus("cancelled", form.kind === "crew" ? "Cancel this crew job?" : "Cancel this hire? Its kit is freed up for other hires.")}>{form.kind === "crew" ? "Cancel job" : "Cancel hire"}</button>}
              {form.id && closed && <button type="button" disabled={busy} style={btnLine} onClick={() => setStatus("quote", "Reopen this hire as a quote? It stops holding kit until it's confirmed again.")}>Reopen as quote</button>}
              {form.id && ["quote", "cancelled"].includes(form.status) && <button type="button" disabled={busy} className="text-sm font-semibold px-2" style={{ color: "var(--tws-bad-ink)" }} onClick={remove}>Delete</button>}
              <button type="button" className="text-sm px-2 ml-auto" style={muted} onClick={() => setForm(null)}>Close</button>
            </div>
          </form>
        ) : null}
      </div>
      {preview && (
        <div role="dialog" aria-modal="true" aria-label="PDF preview" className="fixed inset-0 z-50 flex flex-col" style={{ background: "rgba(0,0,0,0.6)" }}>
          <div className="flex justify-end gap-2 p-3"><a href={preview} target="_blank" rel="noopener" style={{ ...btnSolid, background: "var(--tws-card)", color: "var(--tws-ink)", border: "1px solid var(--tws-line)" }}>Open in a new tab</a><button type="button" style={{ ...btnSolid, background: "var(--tws-card)", color: "var(--tws-ink)", border: "1px solid var(--tws-line)" }} onClick={() => { URL.revokeObjectURL(preview); setPreview(null); }}>Close preview</button></div>
          <iframe title="PDF preview" src={preview} className="flex-1 mx-3 mb-3 bg-white" />
        </div>
      )}
    </>
  );
}
