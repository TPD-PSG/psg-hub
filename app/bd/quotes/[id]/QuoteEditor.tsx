"use client";

// Workshop quoting (28 Nov 2026): each section is a quote item, a subtotal wrapper with its lines
// nested under it. Lines are material, labour or misc; each can be hidden on the client's PDF or
// shown without its price, and a whole item can be left out of the totals and the PDF.
// Edit a quote: header, line items (our cost and the sell price), live totals and margin,
// status, PDF for the client, and "Save as template". Workshop feedback (27 Nov 2026): an
// "Add a line" bar that clears after each line, stock and last-paid-price lookup, units that
// follow the section, insert a line anywhere, section subtotals, a running total, and Preview.
import { addClient } from "@/components/QuickAdd";
import SearchSelect from "@/components/SearchSelect";
import VenuePicker from "@/components/VenuePicker";
import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { ITEM_TYPES, JOB_TYPES, LINE_KINDS, defaultKind, quoteTotals, readSectionTypes } from "@/lib/quotes";
import { TITLE_NOTE_DEFAULT, downloadQuotePDF, quotePdfUrl, resourceType } from "@/lib/quotePdf";
import { QUOTE_SECTIONS, unitsFor } from "@/lib/quoteUnits";
import { fmtDate } from "@/lib/format";
import { STATUS_STYLE } from "../QuotesView";
import VoiceDraft from "./VoiceDraft";
import QuoteKitPicker from "@/components/quotes/QuoteKitPicker";
import CreditWarning from "@/components/CreditWarning";
import type { SalesLine } from "@/lib/salesKit";

export type Option = { id: number; name: string; hasSpace?: boolean };
type Line = { section: string | null; description: string; quantity: number; unit: string | null; unitCost: number; unitPrice: number; kind?: string | null; hideLine?: boolean; hidePrice?: boolean; leaveOut?: boolean };
export type QuoteDetail = {
  id: number; number: string; title: string; jobType: string; status: string; vatRate: number;
  validUntil: string | null; terms: string | null; internalNotes: string | null; showSubtotals?: boolean; leaveOutTerms?: boolean; titlePage?: boolean; titleNote?: string | null; pdfDetail?: string; sectionTypes?: string | null; createdAt: string; sentAt: string | null; decidedAt: string | null;
  entity: (Option & { quoteTerms?: string | null }) | null; client: (Option & { billingName: string | null; billingAddress: string | null; billingEmail: string | null; address: string | null }) | null;
  opportunity: { id: number; title: string; stage: string } | null; job: { id: number; number: string; title: string; endDate?: string | null; deliveryMethod?: string | null; deliveryNotes?: string | null } | null;
  customerPo?: string | null; paymentTerms?: string | null; dueDate?: string | null; shippingMethod?: string | null; shipTo?: string | null;
  createdBy: Option | null; lines: Line[];
};
// kind "" = work it out from the unit/section when the line is added
type Row = { section: string; description: string; quantity: string; unit: string; unitCost: string; unitPrice: string; kind: string; hideLine: boolean; hidePrice: boolean; leaveOut: boolean };

const inp = "w-full rounded px-2 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const gbp = (n: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(n);
const toRow = (l: Line): Row => ({ section: l.section ?? "", description: l.description, quantity: String(l.quantity), unit: l.unit ?? "", unitCost: String(l.unitCost), unitPrice: String(l.unitPrice), kind: l.kind ?? defaultKind(l.section, l.unit), hideLine: !!l.hideLine, hidePrice: !!l.hidePrice, leaveOut: !!l.leaveOut });
const num = (s: string) => (s.trim() === "" ? 0 : Number(s) || 0);
const ADJUSTMENT = "Item price adjustment";
const BLANK_ROW: Row = { section: "", description: "", quantity: "1", unit: "", unitCost: "", unitPrice: "", kind: "", hideLine: false, hidePrice: false, leaveOut: false };
/** Lines of one item kept together, items in the order they first appear (workshop quoting, 28 Nov 2026). */
const groupRows = (rs: Row[]) => {
  const order: string[] = [];
  for (const r of rs) { const k = r.section.trim().toLowerCase(); if (!order.includes(k)) order.push(k); }
  return order.flatMap(k => rs.filter(r => r.section.trim().toLowerCase() === k));
};
type Lookup = {
  labour?: { id: number; name: string; dayRate: number | null }[];
  stock: { id: number; name: string; unit: string; quantity: number; unitCost: number | null; section: string | null; supplier: string | null }[];
  recent: { description: string; unit: string | null; unitCost: number; supplier: string | null; poNumber: string; date: string }[];
};
const qtyFmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, ""));
const sameSection = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// listHref/jobsBase: inside a company space the editor's links stay in that space
// a venue's delivery address for Ship to (16 Dec 2026, Toby: "can ships to link to venues"): the get-in
// (loading) address when Venues has one, else its main address
type VenueAddr = { name: string; city: string | null; address: string | null; postcode: string | null; dropOff?: { loadingAddress: string | null; loadingPostcode: string | null } | null };
function shipToText(v: VenueAddr) {
  const parts = (t: string | null | undefined) => (t ?? "").split(/[\n,]+/).map(x => x.trim()).filter(Boolean);
  const load = parts(v.dropOff?.loadingAddress);
  const lines = load.length ? load : parts(v.address);
  const has = (x: string) => lines.some(l => l.toLowerCase().includes(x.toLowerCase()));
  for (const x of [v.city, load.length ? v.dropOff?.loadingPostcode ?? v.postcode : v.postcode]) if (x && x.trim() && !has(x.trim())) lines.push(x.trim());
  return [load.length ? `${v.name} (get-in)` : v.name, ...lines.filter(l => l.toLowerCase() !== v.name.toLowerCase())].join("\n").slice(0, 300);
}

export default function QuoteEditor({ initial, entities, clients, deals, listHref = "/bd/quotes", jobsBase = "/jobs" }: {
  initial: QuoteDetail; entities: Option[]; clients: Option[]; deals: Option[]; listHref?: string; jobsBase?: string;
}) {
  const [clientList, setClientList] = useState(clients); // grows when a client is added from here (15 Dec 2026)
  const [venues, setVenues] = useState<{ id: number; name: string; city: string | null }[] | null>(null);
  useEffect(() => { fetch("/api/venues?list=1").then(r => (r.ok ? r.json() : [])).then(v => setVenues(Array.isArray(v) ? v : [])).catch(() => setVenues([])); }, []);
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [head, setHead] = useState({
    title: initial.title, jobType: initial.jobType, entityId: initial.entity ? String(initial.entity.id) : "", clientId: initial.client ? String(initial.client.id) : "",
    opportunityId: initial.opportunity ? String(initial.opportunity.id) : "", vatRate: String(initial.vatRate),
    validUntil: initial.validUntil?.slice(0, 10) ?? "", terms: initial.terms ?? "", internalNotes: initial.internalNotes ?? "",
    showSubtotals: !!initial.showSubtotals, titlePage: !!initial.titlePage, leaveOutTerms: !!initial.leaveOutTerms, titleNote: initial.titleNote ?? "", pdfDetail: initial.pdfDetail === "items" ? "items" : "lines",
    sectionTypes: (readSectionTypes(initial.sectionTypes) ?? {}) as Record<string, string>, // each item's Type on the PDF
    customerPo: initial.customerPo ?? "", paymentTerms: initial.paymentTerms ?? "", dueDate: initial.dueDate?.slice(0, 10) ?? "",
    shippingMethod: initial.shippingMethod ?? "", shipTo: initial.shipTo ?? "",
  });
  const [rows, setRowsRaw] = useState<Row[]>(() => groupRows(initial.lines.map(toRow)));
  const setRows = (f: Row[] | ((rs: Row[]) => Row[])) => setRowsRaw(rs => groupRows(typeof f === "function" ? f(rs) : f));
  // The "Add a line" bar: fill it in, press Add (or Enter), it joins the quote and the boxes clear
  const [entry, setEntry] = useState<Row>({ ...BLANK_ROW, section: initial.lines[initial.lines.length - 1]?.section ?? "" });
  const [insertAt, setInsertAt] = useState<number | null>(null); // add the next line below this row instead of at the end
  const [newItem, setNewItem] = useState<string | null>(null); // "+ New item": the name being typed
  // Collapsed items (big jobs): just the header and subtotal show. Remembered per quote in this browser.
  const collapseKey = `quote-collapsed-${initial.id}`;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from this browser after the page shows (not on the server)
    try { setCollapsed(new Set(JSON.parse(localStorage.getItem(collapseKey) ?? "[]"))); } catch { /* not remembered */ }
  }, [collapseKey]);
  const saveCollapsed = (next: Set<string>) => { setCollapsed(next); try { localStorage.setItem(collapseKey, JSON.stringify([...next])); } catch { /* private window: not remembered */ } };
  const isCollapsed = (name: string) => collapsed.has(name.trim().toLowerCase());
  const toggleItem = (name: string) => { const k = name.trim().toLowerCase(), n = new Set(collapsed); if (n.has(k)) n.delete(k); else n.add(k); saveCollapsed(n); };
  const expandItem = (name: string) => { if (isCollapsed(name)) toggleItem(name); };
  const [markup, setMarkup] = useState("30");
  const [found, setFound] = useState<Lookup | null>(null);
  const [inStock, setInStock] = useState<{ quantity: number; unit: string } | null>(null);
  const [toStock, setToStock] = useState(false); // help desk #6: also put a new material on the company's stock list
  const [stockNote, setStockNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [searching, setSearching] = useState(false); // only search while someone is typing the description
  const descRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  // Saves by itself 2 seconds after the last change (16 Dec 2026, Toby: "make it auto save"). Every change
  // counts up, so a change made while a save is on its way still gets saved after it.
  const [edits, setEdits] = useState(0);
  const changes = useRef(0), failedAt = useRef(-1);
  useEffect(() => { changes.current = edits; }, [edits]);
  const [saveErr, setSaveErr] = useState("");
  const markDirty = () => { setEdits(n => n + 1); setDirty(true); };

  const setH = (patch: Partial<typeof head>) => { setHead(h => ({ ...h, ...patch })); markDirty(); };
  const setRow = (i: number, patch: Partial<Row>) => { setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...patch } : r))); markDirty(); };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const c = [...rows];
    [c[i], c[j]] = [c[j], c[i]];
    setRowsRaw(c); markDirty();
  };

  const liveLines = rows.filter(r => r.description.trim()).map(r => ({ quantity: num(r.quantity), unitCost: num(r.unitCost), unitPrice: num(r.unitPrice), leaveOut: r.leaveOut }));
  const leftOut = rows.filter(r => r.description.trim() && r.leaveOut).reduce((a, r) => a + num(r.quantity) * num(r.unitPrice), 0);
  const t = quoteTotals(liveLines, Number(head.vatRate) || 0);
  const priced = (cost: number) => Math.round(cost * (1 + (Number(markup) || 0) / 100) * 100) / 100;
  // the markup on lines already in (16 Dec 2026, Toby: "when i change the markup rate … can that also apply
  // to things already inserted"): every line with a cost is re-priced at cost + markup; lines with no cost
  // stay as they are. Nothing is kept until Save.
  const costed = rows.filter(r => r.description.trim() && num(r.unitCost) > 0);
  const offMarkup = costed.filter(r => Math.abs(num(r.unitPrice) - priced(num(r.unitCost))) > 0.005).length;
  const applyMarkup = async () => {
    const m = Number(markup) || 0;
    if (!(await confirmDialog(`Re-price ${offMarkup} line${offMarkup === 1 ? "" : "s"} at cost + ${m}%? Lines with no cost stay as they are. Nothing is kept until you press Save.`, { confirmLabel: "Re-price" }))) return;
    setRows(rs => rs.map(r => (r.description.trim() && num(r.unitCost) > 0 ? { ...r, unitPrice: String(priced(num(r.unitCost))) } : r)));
    markDirty();
  };

  // Quote items: each section is an item (a subtotal wrapper) with its lines nested under it.
  // Rows are kept grouped by item, so an item's lines are always together.
  const items: { name: string; idx: number[] }[] = [];
  rows.forEach((r, i) => { const g = items.find(x => sameSection(x.name, r.section)); if (g) g.idx.push(i); else items.push({ name: r.section, idx: [i] }); });
  const subtotal = (g: { idx: number[] }) => g.idx.map(i => rows[i]).filter(r => r.description.trim())
    .reduce((a, r) => ({ cost: a.cost + num(r.quantity) * num(r.unitCost), price: a.price + num(r.quantity) * num(r.unitPrice) }), { cost: 0, price: 0 });
  // Renames since the last save (first name → current), so the build's part follows its item
  const renamed = useRef<Record<string, string>>({});
  const renameItem = (g: { name: string; idx: number[] }, name: string) => {
    const from = Object.keys(renamed.current).find(k => renamed.current[k] === g.name) ?? g.name;
    if (from.trim()) renamed.current[from] = name;
    // the item's Type follows it to its new name
    const was = g.name.trim().toLowerCase(), now = name.trim().toLowerCase();
    if (was && now && was !== now && head.sectionTypes[was]) setHead(h => { const t = { ...h.sectionTypes, [now]: h.sectionTypes[was] }; delete t[was]; return { ...h, sectionTypes: t }; });
    setRowsRaw(rs => rs.map((r, j) => (g.idx.includes(j) ? { ...r, section: name } : r))); markDirty();
  };
  const setItem = (g: { idx: number[] }, patch: Partial<Row>) => { setRows(rs => rs.map((r, j) => (g.idx.includes(j) ? { ...r, ...patch } : r))); markDirty(); };
  // Set an item's price: a hidden "Item price adjustment" line in the item makes up the difference,
  // so the item totals exactly what's typed and the lines keep their own prices (28 Nov 2026)
  const setItemPrice = (g: { name: string; idx: number[] }, raw: string) => {
    const target = Math.round(Number(raw) * 100) / 100;
    if (raw.trim() === "" || !Number.isFinite(target)) return;
    setRows(rs => {
      const inItem = (r: Row) => sameSection(r.section, g.name);
      const others = rs.filter(r => inItem(r) && r.description !== ADJUSTMENT && r.description.trim()).reduce((a, r) => a + num(r.quantity) * num(r.unitPrice), 0);
      const delta = Math.round((target - others) * 100) / 100;
      const without = rs.filter(r => !(inItem(r) && r.description === ADJUSTMENT));
      if (Math.abs(delta) < 0.005) return without;
      const lastAt = without.map(inItem).lastIndexOf(true);
      const adj: Row = { ...BLANK_ROW, section: g.name, description: ADJUSTMENT, quantity: "1", unit: "each", unitCost: "0", unitPrice: String(delta), kind: "misc", hideLine: true, leaveOut: rs.some(r => inItem(r) && r.leaveOut) };
      return [...without.slice(0, lastAt + 1), adj, ...without.slice(lastAt + 1)];
    });
    markDirty();
  };
  // Move a line to another place, taking on that item (drag and drop, 28 Nov 2026). `before` is the
  // row it lands in front of; null = the end of the item.
  const moveLine = (from: number, toItem: string, before: number | null) => {
    setRows(rs => {
      const out = rs.some(x => x.leaveOut && x.section.trim() && sameSection(x.section, toItem)) && !!toItem.trim();
      const line = { ...rs[from], section: toItem, leaveOut: out };
      const rest = rs.filter((_, j) => j !== from);
      let at = before == null ? rest.map(r => sameSection(r.section, toItem)).lastIndexOf(true) + 1 : before > from ? before - 1 : before;
      if (before == null && at === 0) at = rest.length; // an item with no lines left: put it at the end
      return [...rest.slice(0, at), line, ...rest.slice(at)];
    });
    setInsertAt(null); markDirty();
  };
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null); // "row:3" or "item:Coffin Refit", for the highlight
  const dropProps = (key: string, onDrop: (from: number) => void) => ({
    onDragOver: (e: React.DragEvent) => { if (dragFrom == null) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (dropOn !== key) setDropOn(key); },
    onDragLeave: () => setDropOn(d => (d === key ? null : d)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); if (dragFrom != null) onDrop(dragFrom); setDragFrom(null); setDropOn(null); },
  });
  // Up/down move within the item; past its first or last line they move into the next item
  const moveInItem = (g: { name: string; idx: number[] }, i: number, d: -1 | 1) => {
    const p = g.idx.indexOf(i), j = g.idx[p + d];
    if (j != null) return move(i, (j - i) as -1 | 1);
    const gi = items.indexOf(g as (typeof items)[number]), next = items[gi + d];
    if (!next) return;
    if (d === -1) moveLine(i, next.name, null);
    else moveLine(i, next.name, next.idx[0]);
  };

  // Look up stock and last-paid prices as the description is typed
  useEffect(() => {
    const text = entry.description.trim();
    if (text.length < 2 || !searching) return; // the list only shows for 2+ typed characters (see below)
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/quotes/lookup?q=${encodeURIComponent(text)}${head.entityId ? `&entityId=${head.entityId}` : ""}`, { signal: ctl.signal })
        .then(r => (r.ok ? r.json() : null)).then(d => setFound(d && (d.stock.length || d.recent.length || d.labour?.length) ? d : null)).catch(() => {});
    }, 250);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [entry.description, head.entityId, searching]);

  function pick(fill: { description: string; unit: string | null; unitCost: number | null; section?: string | null; kind: string }, stock?: { quantity: number; unit: string }) {
    const cost = fill.unitCost ?? 0;
    // The pick sets the line's type; it only names the item when no item has been chosen yet
    setEntry(e => ({ ...e, description: fill.description, unit: fill.unit ?? e.unit, unitCost: cost ? String(cost) : e.unitCost, unitPrice: cost ? String(priced(cost)) : e.unitPrice, section: e.section || fill.section || "", kind: fill.kind }));
    setInStock(stock ?? null);
    setFound(null); setSearching(false);
  }
  // A material typed in (not picked from stock) can go on the quote company's stock list too
  const stockCompany = entities.find(en => String(en.id) === head.entityId && en.hasSpace);
  const canAddToStock = !!stockCompany && !inStock && !!entry.description.trim() && (entry.kind || defaultKind(entry.section, entry.unit)) === "material";
  async function addToStock(line: { description: string; unit: string; unitCost: string }) {
    const res = await fetch("/api/quotes/stock", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entityId: Number(head.entityId), name: line.description.trim(), unit: line.unit.trim() || undefined, unitCost: line.unitCost.trim() ? num(line.unitCost) : undefined }) }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (res?.status === 201) setStockNote({ ok: true, text: `Added ${d.item.name} to ${d.company} stock (nothing in stock yet; set its section and level on the Materials page)` });
    else if (res?.status === 409) setStockNote({ ok: true, text: d.error });
    else setStockNote({ ok: false, text: `Not added to stock: ${d.error ?? "couldn't reach the Hub"}` });
  }
  function addEntry(e?: React.FormEvent) {
    e?.preventDefault();
    if (!entry.description.trim()) { descRef.current?.focus(); return; }
    setStockNote(null);
    if (toStock && canAddToStock) void addToStock(entry);
    expandItem(entry.section); // show the line just added
    const row: Row = {
      ...entry, unitPrice: entry.unitPrice.trim() === "" && entry.unitCost.trim() !== "" ? String(priced(num(entry.unitCost))) : entry.unitPrice,
      kind: entry.kind || defaultKind(entry.section, entry.unit),
      leaveOut: rows.some(r => r.leaveOut && r.section.trim() && sameSection(r.section, entry.section)), // joins a left-out item as left out
    };
    setRows(rs => (insertAt == null ? [...rs, row] : [...rs.slice(0, insertAt + 1), row, ...rs.slice(insertAt + 1)]));
    if (insertAt != null) setInsertAt(insertAt + 1); // keep adding below the line just added
    markDirty();
    setEntry({ ...BLANK_ROW, section: entry.section }); // clear the boxes, keep the section
    setInStock(null); setFound(null); setSearching(false); setToStock(false);
    descRef.current?.focus();
  }
  // Lines from the kit picker (hire kit or stock): into the Add a line bar's item, after the chosen line if one is
  function addPicked(lines: SalesLine[]) {
    if (!lines.length) return;
    const out = rows.some(r => r.leaveOut && r.section.trim() && sameSection(r.section, entry.section));
    const add: Row[] = lines.map(l => ({ section: l.section, description: l.description, quantity: String(l.quantity), unit: l.unit, unitCost: String(l.unitCost), unitPrice: String(l.unitPrice), kind: l.kind, hideLine: false, hidePrice: l.hidePrice, leaveOut: out }));
    expandItem(entry.section);
    setRows(rs => (insertAt == null ? [...rs, ...add] : [...rs.slice(0, insertAt + 1), ...add, ...rs.slice(insertAt + 1)]));
    if (insertAt != null) setInsertAt(insertAt + add.length);
    markDirty();
  }
  async function showPreview() {
    const saved = dirty ? await put() : q;
    if (saved) setPreview(await quotePdfUrl(saved));
  }
  function closePreview() { if (preview) URL.revokeObjectURL(preview); setPreview(null); }

  async function put(extra: Record<string, unknown> = {}, opts: { quiet?: boolean } = {}) {
    const at = changes.current;
    setSaving(true);
    let res: Response;
    try {
      res = await fetch(`/api/quotes/${q.id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...head, lines: rows.filter(r => r.description.trim()), renamedItems: renamed.current, ...extra }),
      });
    } catch {
      setSaving(false);
      if (opts.quiet) { failedAt.current = at; setSaveErr("Couldn't reach the Hub, so the last changes aren't saved yet. Press Save to try again."); }
      else await alertDialog("Couldn't reach the Hub. Check your connection and try again.");
      return null;
    }
    if (res.ok) renamed.current = {};
    setSaving(false);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (opts.quiet) { failedAt.current = at; setSaveErr(`Not saved: ${body.error ?? "couldn't save the quote"}`); }
      else await alertDialog(body.error ?? "Couldn't save the quote");
      return null;
    }
    setSaveErr(""); failedAt.current = -1;
    setQ(body);
    if (changes.current === at) setDirty(false); // else something changed while saving: the next save gets it
    return body as QuoteDetail;
  }

  // auto-save: 2 seconds after the last change, one save at a time; after a failed save it waits for the
  // next change (or Save) rather than trying again and again
  useEffect(() => {
    if (!dirty || saving || edits === failedAt.current) return;
    const t = setTimeout(() => { void put({}, { quiet: true }); }, 2000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, saving, edits]);
  // leaving with changes not saved yet: the browser asks first
  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving]);

  // A quote that isn't a build yet: open one (at the Quote stage) and link it, so its items become parts
  async function startBuild() {
    if (!await confirmDialog(`Start a build job for "${head.title}"? Each item on this quote becomes one of its parts on the planner (pencilled until the quote is accepted).`)) return;
    const res = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: head.title, jobType: "workshop", entityId: head.entityId || null, clientId: head.clientId || null }) });
    const job = await res.json().catch(() => ({}));
    if (!res.ok) { await alertDialog(job.error ?? "Couldn't start the build"); return; }
    await put({ jobId: job.id });
  }

  async function setStatus(status: string) {
    if (status === "accepted" && !await confirmDialog("Mark this quote accepted? Its price becomes the job's price.")) return;
    await put({ status });
  }
  async function pdf() {
    const saved = dirty ? await put() : q;
    if (saved) await downloadQuotePDF(saved);
  }
  // "Save as template" opens a small inline form, named after the quote to start with
  const [tplName, setTplName] = useState<string | null>(null);
  const saveTemplate = () => setTplName(q.title);
  async function confirmTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!tplName?.trim()) return;
    if (dirty && !(await put())) return;
    const res = await fetch("/api/quote-templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quoteId: q.id, name: tplName }) });
    if (!res.ok) return alertDialog((await res.json().catch(() => ({}))).error ?? "Couldn't save the template");
    setTplName(null);
    await alertDialog("Saved. It's now offered when you start a new quote.");
  }
  async function remove() {
    if (!await confirmDialog(`Delete quote ${q.number}? This can't be undone.`)) return;
    const res = await fetch(`/api/quotes/${q.id}`, { method: "DELETE" });
    if (!res.ok) return alertDialog((await res.json().catch(() => ({}))).error ?? "Couldn't delete it");
    router.push(listHref);
  }

  const st = STATUS_STYLE[q.status];
  return (
    <div className="space-y-5 w-full">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <Link href={listHref} className="text-xs" style={{ color: "var(--psg-muted)" }}>← Quotes</Link>
          <h1 className="text-2xl font-bold text-white mt-1 break-words">{q.number}</h1>
          <p className="text-sm" style={{ color: "var(--psg-muted)" }}>
            <span style={{ color: st?.color }}>{st?.label ?? q.status}</span>
            {q.sentAt && ` · sent ${fmtDate(q.sentAt)}`}{q.decidedAt && ` · ${q.status} ${fmtDate(q.decidedAt)}`}
            {q.createdBy && ` · by ${q.createdBy.name}`}
            {q.job && <> · job <Link href={`${jobsBase}/${q.job.id}`} className="text-blue-400">{q.job.number}</Link></>}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          {saveErr && <span role="alert" className="text-xs max-w-xs" style={{ color: "#f87171" }}>{saveErr}</span>}
          <button type="button" onClick={() => put()} disabled={saving || !dirty} className="text-white px-4 py-2 rounded text-sm font-medium disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)" }}>{saving ? "Saving…" : dirty ? "Save" : "Saved"}</button>
          <button type="button" onClick={showPreview} className="border px-3 py-2 rounded text-sm hover:bg-white/5 text-white" style={{ borderColor: "var(--psg-card-border)" }}>Preview</button>
          <button type="button" onClick={pdf} className="border px-3 py-2 rounded text-sm hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>PDF for client</button>
          {q.status === "draft" && <button type="button" onClick={() => setStatus("sent")} className="border px-3 py-2 rounded text-sm" style={{ borderColor: "#5b8def", color: "#5b8def" }}>Mark sent</button>}
          {(q.status === "sent" || q.status === "draft") && <>
            <button type="button" onClick={() => setStatus("accepted")} className="border px-3 py-2 rounded text-sm" style={{ borderColor: "#1fae7a", color: "#1fae7a" }}>Accepted</button>
            <button type="button" onClick={() => setStatus("declined")} className="border px-3 py-2 rounded text-sm" style={{ borderColor: "#f87171", color: "#f87171" }}>Declined</button>
          </>}
          {(q.status === "accepted" || q.status === "declined") && <button type="button" onClick={() => setStatus("sent")} className="text-xs" style={{ color: "var(--psg-muted)" }}>Reopen</button>}
        </div>
      </div>

      {/* Header */}
      <div className="rounded-lg border p-4 grid gap-3 md:grid-cols-3" style={card}>
        <div className="md:col-span-3"><label htmlFor="q-title" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Title (on the PDF)</label>
          <input id="q-title" className={inp} style={inpStyle} value={head.title} onChange={e => setH({ title: e.target.value })} /></div>
        <div><label htmlFor="q-client" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Client</label>
          <SearchSelect id="q-client" className={inp} style={inpStyle} listStyle={{ ...inpStyle, color: "#fff" }} value={String(head.clientId ?? "")} placeholder="Type a client's name" noneLabel="None" options={clientList.map(c => ({ value: String(c.id), label: c.name }))} onChange={v => setH({ clientId: v })}
            addLabel="new client" onAdd={async t => { const c = await addClient(t); if (!c) return; setClientList(l => [...l, { id: c.id, name: c.name }]); setH({ clientId: String(c.id) }); }} />
          <CreditWarning clientId={head.clientId} className="mt-1" /></div>
        <div><label htmlFor="q-deal" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>BD deal</label>
          <select id="q-deal" className={inp} style={inpStyle} value={head.opportunityId} onChange={e => setH({ opportunityId: e.target.value })}>
            <option value="">— None —</option>{deals.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select></div>
        <div><label htmlFor="q-entity" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Company (on the PDF)</label>
          <select id="q-entity" className={inp} style={inpStyle} value={head.entityId} onChange={e => setH({ entityId: e.target.value })}>
            <option value="">Production Solutions Group</option>{entities.map(en => <option key={en.id} value={en.id}>{en.name}</option>)}
          </select></div>
        <div><label htmlFor="q-type" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Type of work</label>
          <select id="q-type" className={inp} style={inpStyle} value={head.jobType} onChange={e => setH({ jobType: e.target.value })}>
            {JOB_TYPES.map(jt => <option key={jt.key} value={jt.key}>{jt.label}</option>)}
          </select></div>
        <div><label htmlFor="q-valid" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Valid until</label>
          <input id="q-valid" type="date" className={inp} style={inpStyle} value={head.validUntil} onChange={e => setH({ validUntil: e.target.value })} /></div>
        <div><label htmlFor="q-vat" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>VAT %</label>
          <input id="q-vat" type="number" min={0} max={100} step="0.5" className={inp} style={inpStyle} value={head.vatRate} onChange={e => setH({ vatRate: e.target.value })} /></div>
        {/* Sales-quote details (boxes on a company space's PDF, e.g. TWS) */}
        <div><label htmlFor="q-po" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Customer PO</label>
          <input id="q-po" className={inp} style={inpStyle} value={head.customerPo} maxLength={60} onChange={e => setH({ customerPo: e.target.value })} /></div>
        <div><label htmlFor="q-pay" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Payment terms</label>
          <input id="q-pay" className={inp} style={inpStyle} value={head.paymentTerms} maxLength={60} list="q-pay-list" onChange={e => setH({ paymentTerms: e.target.value })} placeholder="e.g. 50 / 30 / 20" />
          <datalist id="q-pay-list"><option value="In advance" /><option value="50 / 30 / 20" /><option value="50 / 50" /><option value="100% on order" /><option value="30 days" /></datalist></div>
        <div><label htmlFor="q-due" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Due date{q.job?.endDate && !head.dueDate ? " (else the build's due-out)" : ""}</label>
          <input id="q-due" type="date" className={inp} style={inpStyle} value={head.dueDate} onChange={e => setH({ dueDate: e.target.value })} /></div>
        <div><label htmlFor="q-ship" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Shipping method</label>
          <input id="q-ship" className={inp} style={inpStyle} value={head.shippingMethod} maxLength={60} list="q-ship-list" onChange={e => setH({ shippingMethod: e.target.value })} placeholder="e.g. Client collection" />
          <datalist id="q-ship-list"><option value="Client collection" /><option value="Client shipping" /><option value="Delivered by us" /><option value="Night Run" /></datalist></div>
        <div className="md:col-span-2"><label htmlFor="q-shipto" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Ship to</label>
          {venues?.length !== 0 && <div className="mb-1.5"><VenuePicker ariaLabel="Ship to a venue from Venues" className={inp} style={inpStyle} listStyle={{ ...inpStyle, color: "#fff" }} venues={venues ?? []} value={null}
            placeholder={venues ? "Ship to a venue: type its name or town" : "Loading venues…"} onPick={async v => {
              if (!v) return;
              const full: VenueAddr | null = await fetch(`/api/venues/${v.id}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
              setH({ shipTo: shipToText(full ?? { name: v.name, city: v.city, address: null, postcode: null }) });
            }} /></div>}
          <textarea id="q-shipto" rows={Math.min(6, Math.max(2, (head.shipTo || "").split("\n").length))} className={inp} style={inpStyle} value={head.shipTo} maxLength={300} onChange={e => setH({ shipTo: e.target.value })} placeholder="Delivery address, if it's going somewhere" /></div>
      </div>

      {/* Lines */}
      <div className="rounded-lg border" style={card}>
        {/* New item: name it, then the Add a line bar below is set to it for its first line */}
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
          {newItem == null ? (
            <button type="button" onClick={() => setNewItem("")} className="text-white px-3 py-1 rounded text-xs font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>+ New item</button>
          ) : (
            <>
              <label htmlFor="q-new-item" className="text-xs" style={{ color: "var(--psg-muted)" }}>New item</label>
              <input id="q-new-item" autoFocus className={inp} style={{ ...inpStyle, width: 240 }} value={newItem} maxLength={80} placeholder="e.g. Coffin lid"
                onChange={e => setNewItem(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Escape") setNewItem(null);
                  if (e.key === "Enter") { e.preventDefault(); (e.currentTarget.nextElementSibling as HTMLButtonElement | null)?.click(); }
                }} />
              <button type="button" disabled={!newItem.trim()} onClick={() => {
                const name = newItem.trim();
                if (items.some(g => sameSection(g.name, name))) { void alertDialog(`There's already an item called "${name}". Use + line on it to add to it.`); return; }
                setEntry(en => ({ ...BLANK_ROW, quantity: en.quantity || "1", section: name }));
                setInsertAt(null); setNewItem(null);
                setTimeout(() => descRef.current?.focus(), 0);
              }} className="text-white px-3 py-1 rounded text-xs font-medium disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)" }}>Start item</button>
              <button type="button" onClick={() => setNewItem(null)} className="text-xs" style={{ color: "var(--psg-muted)" }}>Cancel</button>
            </>
          )}
          <span className="text-xs ml-auto" style={{ color: "var(--psg-muted)" }}>
            {q.job
              ? <>Each item is a part of build <Link href={`${jobsBase}/${q.job.id}`} className="text-blue-400">{q.job.number}</Link> on the planner{q.status === "accepted" ? "" : " (pencilled until this quote is accepted)"}. Labour lines set its time; material lines, its materials.</>
              : <>An item groups its lines with a subtotal. Once this quote has a build, each item becomes one of its parts on the planner.</>}
          </span>
          {stockCompany && (
            <VoiceDraft quoteId={q.id} markup={markup} onAdd={lines => {
              setRows(rs => [...rs.filter(r => r.description.trim()), ...lines.map(l => toRow({ section: l.section, description: l.description, quantity: l.quantity, unit: l.unit || null, unitCost: l.unitCost, unitPrice: l.unitPrice, kind: l.kind }))]);
              markDirty();
              void alertDialog(`Added ${lines.length} line${lines.length === 1 ? "" : "s"}. Check them, then Save.`);
            }} />
          )}
          {!q.job && head.jobType === "workshop" && (
            <button type="button" disabled={saving} onClick={startBuild} className="text-xs text-blue-400 disabled:opacity-40">Start a build from this quote</button>
          )}
          {items.filter(g => g.name.trim()).length > 1 && (
            <span className="flex gap-2 text-xs">
              <button type="button" onClick={() => saveCollapsed(new Set(items.filter(g => g.name.trim()).map(g => g.name.trim().toLowerCase())))} className="text-blue-400">Collapse all</button>
              <button type="button" onClick={() => saveCollapsed(new Set())} className="text-blue-400">Expand all</button>
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
        <table className="w-full text-sm" style={{ minWidth: 1200 }}>
          <thead>
            <tr className="text-xs" style={{ color: "var(--psg-muted)" }}>
              <th className="text-left font-medium px-2 py-2 w-44">Type</th><th className="text-left font-medium px-2 py-2">Description *</th>
              <th className="text-left font-medium px-2 py-2 w-20">Qty</th><th className="text-left font-medium px-2 py-2 w-24">Unit</th>
              <th className="text-left font-medium px-2 py-2 w-28" title="What it costs us (not on the PDF)">Our cost</th><th className="text-left font-medium px-2 py-2 w-28">Price</th>
              <th className="text-right font-medium px-2 py-2 w-28">Line total</th><th className="text-right font-medium px-2 py-2 w-16">Margin</th>
              <th className="text-left font-medium px-2 py-2 w-40" title="How the line shows on the client's PDF">On the PDF</th><th className="w-16" />
            </tr>
          </thead>
          {items.map((g, gi) => {
            const sub = subtotal(g), out = g.idx.some(i => rows[i].leaveOut);
            const named = !!g.name.trim();
            return (
              <tbody key={gi} style={out ? { opacity: 0.55 } : undefined}>
                {/* The item: its name, subtotal and whether it counts */}
                {(named || items.length > 1) && (
                  <tr className="border-t-2" {...dropProps(`item:${g.name}`, from => moveLine(from, g.name, null))}
                    style={{ borderColor: "var(--psg-card-border)", backgroundColor: dropOn === `item:${g.name}` ? "rgba(91,141,239,0.3)" : "rgba(91,141,239,0.08)" }}>
                    {/* One price per item: the item's Type on the PDF sits in the Type column, in line with its name (17 Dec 2026, Toby) */}
                    {named && head.pdfDetail === "items" && !!q.entity?.hasSpace ? (
                      <>
                        <td className="px-2 py-1.5">
                          <div className="flex items-center gap-1.5">
                            <button type="button" onClick={() => toggleItem(g.name)} aria-expanded={!isCollapsed(g.name)} aria-label={`${isCollapsed(g.name) ? "Open" : "Collapse"} ${g.name}`}
                              className="w-6 shrink-0 text-sm" style={{ color: "var(--psg-muted)" }}>{isCollapsed(g.name) ? "▸" : "▾"}</button>
                            <input aria-label={`Type on the PDF for ${g.name}`} title="What the Type column says for this item on the client's PDF. Pick one or type your own."
                              list="q-item-types" placeholder={resourceType(g.name)} className={`${inp} min-w-0`} style={inpStyle} maxLength={40}
                              value={head.sectionTypes[g.name.trim().toLowerCase()] ?? ""}
                              onChange={e => { const k = g.name.trim().toLowerCase(), v = e.target.value; setH({ sectionTypes: (() => { const t = { ...head.sectionTypes }; if (v.trim()) t[k] = v; else delete t[k]; return t; })() }); }} />
                          </div>
                        </td>
                        <td className="px-2 py-1.5">
                          <input aria-label={`Item name: ${g.name}`} className={`${inp} font-semibold`} style={inpStyle} value={g.name} onChange={e => renameItem(g, e.target.value)} />
                        </td>
                      </>
                    ) : (
                    <td colSpan={2} className="px-2 py-1.5">
                      <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => toggleItem(g.name)} aria-expanded={!isCollapsed(g.name)} aria-label={`${isCollapsed(g.name) ? "Open" : "Collapse"} ${g.name || "these lines"}`}
                        className="w-6 shrink-0 text-sm" style={{ color: "var(--psg-muted)" }}>{isCollapsed(g.name) ? "▸" : "▾"}</button>
                      {named ? (
                        <input aria-label={`Item name: ${g.name}`} className={`${inp} font-semibold`} style={inpStyle} value={g.name} onChange={e => renameItem(g, e.target.value)} />
                      ) : <span className="text-xs font-semibold" style={{ color: "var(--psg-muted)" }}>Lines not in an item</span>}
                      </div>
                    </td>
                    )}
                    <td colSpan={2} className="px-2 py-1.5 text-xs" style={{ color: "var(--psg-muted)" }}>{g.idx.length} line{g.idx.length === 1 ? "" : "s"}</td>
                    <td className="px-2 py-1.5 text-xs tabular-nums" style={{ color: "var(--psg-muted)" }} title="Our cost for this item">{gbp(sub.cost)}</td><td />
                    <td className="px-2 py-1.5">
                      {/* The item's price: type a figure to set it (the difference goes on a hidden adjustment line) */}
                      <input key={`${g.name}|${sub.price.toFixed(2)}`} aria-label={`Price for ${g.name || "these lines"}`} title="Item subtotal. Type a price to set it: a hidden adjustment line makes up the difference"
                        type="number" step="any" className={`${inp} text-right font-semibold tabular-nums`} style={inpStyle} defaultValue={sub.price.toFixed(2)}
                        onBlur={e => { if (Number(e.target.value) !== Math.round(sub.price * 100) / 100) setItemPrice(g, e.target.value); }}
                        onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }} />
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-xs" style={{ color: "var(--psg-muted)" }}>{sub.price ? `${Math.round(((sub.price - sub.cost) / sub.price) * 100)}%` : "—"}</td>
                    <td className="px-2 py-1.5 text-xs">
                      {named && <label className="flex items-center gap-1.5 cursor-pointer" title="Leave the whole item out of the totals and the client's PDF (e.g. an option the client hasn't taken)" style={{ color: out ? "#fbbf24" : "var(--psg-muted)" }}>
                        <input type="checkbox" checked={out} onChange={e => setItem(g, { leaveOut: e.target.checked })} />{out ? "Left out" : "Leave out"}
                      </label>}
                    </td>
                    <td className="px-1 py-1.5 text-xs whitespace-nowrap">
                      <button type="button" title="Add a line to this item" onClick={() => { expandItem(g.name); setInsertAt(g.idx[g.idx.length - 1]); setEntry(en => ({ ...en, section: g.name })); descRef.current?.focus(); }} style={{ color: "var(--psg-muted)" }}>＋ line</button>
                    </td>
                  </tr>
                )}
                {!((named || items.length > 1) && isCollapsed(g.name)) && g.idx.map(i => {
                  const r = rows[i];
                  const total = num(r.quantity) * num(r.unitPrice), cost = num(r.quantity) * num(r.unitCost);
                  const m = total ? Math.round(((total - cost) / total) * 100) : null;
                  const muted = r.hideLine || r.hidePrice;
                  return (
                    <tr key={i} className="border-t align-top" {...dropProps(`row:${i}`, from => { if (from !== i) moveLine(from, r.section, i); })}
                      style={{ borderColor: "var(--psg-card-border)", ...(dropOn === `row:${i}` ? { boxShadow: "inset 0 2px 0 #5b8def" } : insertAt === i ? { boxShadow: "inset 0 -2px 0 #5b8def" } : {}), ...(dragFrom === i ? { opacity: 0.4 } : {}) }}>
                      <td className={`py-1.5 pr-2 ${named || items.length > 1 ? "pl-1" : "pl-1"}`}>
                        <div className="flex items-center gap-1">
                        {/* Drag handle: drop on a line to move there, or on an item's header to add it to that item */}
                        <span draggable aria-hidden="true" title="Drag to move this line to another place or item"
                          onDragStart={e => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); setDragFrom(i); }}
                          onDragEnd={() => { setDragFrom(null); setDropOn(null); }}
                          className={`cursor-grab select-none px-1 ${named || items.length > 1 ? "ml-2" : ""}`} style={{ color: "var(--psg-muted)" }}>⋮⋮</span>
                        <select aria-label="Line type" className={inp} style={inpStyle} value={r.kind || "misc"} onChange={e => setRow(i, { kind: e.target.value })}>
                          {LINE_KINDS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}
                        </select></div></td>
                      <td className="px-2 py-1.5"><input aria-label="Description" className={inp} style={{ ...inpStyle, ...(r.hideLine ? { textDecoration: "line-through" } : {}) }} value={r.description} onChange={e => setRow(i, { description: e.target.value })} /></td>
                      <td className="px-2 py-1.5"><input aria-label="Quantity" type="number" step="any" className={inp} style={inpStyle} value={r.quantity} onChange={e => setRow(i, { quantity: e.target.value })} /></td>
                      <td className="px-2 py-1.5"><input aria-label="Unit" list={`q-units-${i}`} className={inp} style={inpStyle} value={r.unit} onChange={e => setRow(i, { unit: e.target.value })} />
                        <datalist id={`q-units-${i}`}>{unitsFor(r.section, r.kind).map(u => <option key={u} value={u} />)}</datalist></td>
                      <td className="px-2 py-1.5"><input aria-label="Our cost each" type="number" step="any" className={inp} style={inpStyle} value={r.unitCost} onChange={e => setRow(i, { unitCost: e.target.value })} /></td>
                      <td className="px-2 py-1.5"><input aria-label="Price each" type="number" step="any" className={inp} style={inpStyle} value={r.unitPrice} onChange={e => setRow(i, { unitPrice: e.target.value })} /></td>
                      <td className="px-2 py-2 text-right text-white tabular-nums">{gbp(total)}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-xs" style={{ color: m != null && m < 0 ? "#f87171" : "var(--psg-muted)" }}>{m == null ? "—" : `${m}%`}</td>
                      <td className="px-2 py-1.5 text-xs">
                        {/* Mutes: on the client's PDF only; the line always counts in the item and totals */}
                        <div className="flex gap-1">
                          <button type="button" aria-pressed={r.hideLine} title="Hide this line on the client's PDF (it still counts in the item and totals)" onClick={() => setRow(i, { hideLine: !r.hideLine, hidePrice: false })}
                            className="rounded px-1.5 py-0.5 border whitespace-nowrap" style={r.hideLine ? { backgroundColor: "#fbbf24", borderColor: "#fbbf24", color: "#1a1a1a" } : { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Hide line</button>
                          <button type="button" aria-pressed={r.hidePrice} disabled={r.hideLine} title="Show this line on the client's PDF without its price (it still counts)" onClick={() => setRow(i, { hidePrice: !r.hidePrice })}
                            className="rounded px-1.5 py-0.5 border whitespace-nowrap disabled:opacity-40" style={r.hidePrice ? { backgroundColor: "#fbbf24", borderColor: "#fbbf24", color: "#1a1a1a" } : { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>No £</button>
                        </div>
                        {muted && <span className="sr-only">{r.hideLine ? "Hidden on the PDF" : "Shown without price"}</span>}
                      </td>
                      <td className="px-1 py-2 whitespace-nowrap text-xs">
                        <button type="button" aria-label="Move up" onClick={() => moveInItem(g, i, -1)} style={{ color: "var(--psg-muted)" }}>↑</button>
                        <button type="button" aria-label="Move down" onClick={() => moveInItem(g, i, 1)} className="ml-1" style={{ color: "var(--psg-muted)" }}>↓</button>
                        <button type="button" aria-label="Add a line below this one" title="Add the next line below this one" onClick={() => { setInsertAt(insertAt === i ? null : i); setEntry(en => ({ ...en, section: r.section })); descRef.current?.focus(); }} className="ml-2" style={{ color: insertAt === i ? "#5b8def" : "var(--psg-muted)" }}>＋</button>
                        <button type="button" aria-label="Remove line" onClick={() => { setRows(rs => rs.filter((_, j) => j !== i)); setInsertAt(null); markDirty(); }} className="ml-2 text-red-400">×</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
        </div>
        <datalist id="q-item-types">{ITEM_TYPES.map(t => <option key={t} value={t} />)}</datalist>
        <datalist id="q-sections">{[...new Set([...rows.map(r => r.section).filter(Boolean), ...QUOTE_SECTIONS])].map(s => <option key={s} value={s} />)}</datalist>
        {rows.length === 0 && <p className="px-3 py-4 text-sm" style={{ color: "var(--psg-muted)" }}>No lines yet. Add the first one below.</p>}

        <QuoteKitPicker entityId={head.entityId} companyName={entities.find(en => String(en.id) === head.entityId)?.name ?? null}
          section={entry.section} markup={Number(markup) || 0} onAdd={addPicked} />
        {/* Add a line */}
        <form onSubmit={addEntry} className="border-t p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "rgba(91,141,239,0.06)" }} aria-label="Add a line">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-white">{insertAt == null ? (entry.section.trim() && !items.some(g => sameSection(g.name, entry.section)) ? `Add the first line of the new item "${entry.section.trim()}"` : entry.section.trim() ? `Add a line to ${entry.section.trim()}` : "Add a line") : `Add a line below line ${insertAt + 1}`}{insertAt != null && <button type="button" onClick={() => setInsertAt(null)} className="ml-2 font-normal text-blue-400">add at the end instead</button>}</span>
            <label className="text-xs flex items-center gap-1.5" style={{ color: "var(--psg-muted)" }}>Markup on cost
              <input aria-label="Markup percent" type="number" step="any" className={inp} style={{ ...inpStyle, width: 64 }} value={markup} onChange={e => setMarkup(e.target.value)} />%
              {offMarkup > 0 && <button type="button" onClick={() => void applyMarkup()} className="ml-1 px-2 py-1 rounded border text-xs text-white hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)" }}
                title="Re-price every line that has a cost at cost + this markup">Apply to {offMarkup} line{offMarkup === 1 ? "" : "s"} already in</button>}</label>
          </div>
          <div className="grid gap-2 grid-cols-2 md:grid-cols-[9rem_7rem_minmax(0,1fr)_5rem_6rem_7rem_7rem_auto] items-start">
            <input aria-label="New line item" list="q-sections" placeholder="Item, e.g. Coffin refit" className={inp} style={inpStyle} value={entry.section} onChange={e => setEntry({ ...entry, section: e.target.value })} />
            <select aria-label="New line type" className={inp} style={inpStyle} value={entry.kind} onChange={e => setEntry({ ...entry, kind: e.target.value })}>
              <option value="">Type: auto</option>
              {LINE_KINDS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}
            </select>
            <div className="relative col-span-2 md:col-span-1">
              <input ref={descRef} aria-label="New line description" placeholder="Description: type to search stock and past prices" autoComplete="off" className={inp} style={inpStyle}
                value={entry.description} onChange={e => { setEntry({ ...entry, description: e.target.value }); setInStock(null); setSearching(true); }}
                onKeyDown={e => { if (e.key === "Escape") { setFound(null); setSearching(false); } }} />
              {found && searching && entry.description.trim().length >= 2 && (
                <div className="absolute z-30 left-0 right-0 mt-1 rounded border shadow-xl max-h-72 overflow-y-auto text-xs" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }} role="listbox" aria-label="Stock and past prices">
                  {!!found.labour?.length && <div className="px-2 pt-2 pb-1 uppercase tracking-wider text-[10px]" style={{ color: "var(--psg-muted)" }}>Labour</div>}
                  {found.labour?.map(lb => (
                    <button key={`l${lb.id}`} type="button" role="option" aria-selected={false} onClick={() => pick({ description: lb.name, unit: "days", unitCost: lb.dayRate, section: "Labour", kind: "labour" })}
                      className="w-full text-left px-2 py-1.5 hover:bg-white/10 flex justify-between gap-3">
                      <span className="text-white truncate">{lb.name}</span>
                      <span className="shrink-0 tabular-nums" style={{ color: "var(--psg-muted)" }}>{lb.dayRate != null ? `${gbp(lb.dayRate)}/day · ${gbp(lb.dayRate / 8)}/hour` : "no day rate yet"}</span>
                    </button>
                  ))}
                  {found.stock.length > 0 && <div className="px-2 pt-2 pb-1 uppercase tracking-wider text-[10px]" style={{ color: "var(--psg-muted)" }}>In stock</div>}
                  {found.stock.map(st => (
                    <button key={`s${st.id}`} type="button" role="option" aria-selected={false} onClick={() => pick({ description: st.name, unit: st.unit, unitCost: st.unitCost, section: st.section, kind: "material" }, { quantity: st.quantity, unit: st.unit })}
                      className="w-full text-left px-2 py-1.5 hover:bg-white/10 flex justify-between gap-3">
                      <span className="text-white truncate">{st.name}{st.section ? <span style={{ color: "var(--psg-muted)" }}> · {st.section}</span> : null}</span>
                      <span className="shrink-0 tabular-nums" style={{ color: "var(--psg-muted)" }}>{qtyFmt(st.quantity)} {st.unit} in stock{st.unitCost != null ? ` · ${gbp(st.unitCost)}/${st.unit}` : ""}</span>
                    </button>
                  ))}
                  {found.recent.length > 0 && <div className="px-2 pt-2 pb-1 uppercase tracking-wider text-[10px]" style={{ color: "var(--psg-muted)" }}>Last paid (purchase orders)</div>}
                  {found.recent.map(rc => (
                    <button key={`r${rc.poNumber}${rc.description}`} type="button" role="option" aria-selected={false} onClick={() => pick({ description: rc.description, unit: rc.unit, unitCost: rc.unitCost, kind: "material" })}
                      className="w-full text-left px-2 py-1.5 hover:bg-white/10 flex justify-between gap-3">
                      <span className="text-white truncate">{rc.description}</span>
                      <span className="shrink-0 tabular-nums" style={{ color: "var(--psg-muted)" }}>{gbp(rc.unitCost)}{rc.unit ? `/${rc.unit}` : ""} · {rc.supplier ?? "supplier"} · {fmtDate(rc.date)}</span>
                    </button>
                  ))}
                  <button type="button" onClick={() => { setFound(null); setSearching(false); }} className="w-full text-left px-2 py-1.5 border-t" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Custom line: keep what I typed</button>
                </div>
              )}
            </div>
            <input aria-label="New line quantity" type="number" step="any" placeholder="Qty" className={inp} style={inpStyle} value={entry.quantity} onChange={e => setEntry({ ...entry, quantity: e.target.value })} />
            <div>
              <input aria-label="New line unit" list="q-entry-units" placeholder="Unit" className={inp} style={inpStyle} value={entry.unit} onChange={e => setEntry({ ...entry, unit: e.target.value })} />
              <datalist id="q-entry-units">{unitsFor(entry.section, entry.kind || null).map(u => <option key={u} value={u} />)}</datalist>
            </div>
            <input aria-label="New line our cost each" type="number" step="any" placeholder="Our cost" className={inp} style={inpStyle} value={entry.unitCost}
              onChange={e => setEntry({ ...entry, unitCost: e.target.value })} />
            <input aria-label="New line price each" type="number" step="any" className={inp} style={inpStyle} value={entry.unitPrice}
              placeholder={entry.unitCost.trim() ? `${priced(num(entry.unitCost))}` : "Price"} onChange={e => setEntry({ ...entry, unitPrice: e.target.value })} />
            <button type="submit" className="text-white px-3 py-1.5 rounded text-sm font-medium whitespace-nowrap" style={{ backgroundColor: "var(--psg-blue)" }}>Add line</button>
          </div>
          {canAddToStock && (
            <label className="text-xs flex items-center gap-1.5 text-white w-fit">
              <input type="checkbox" checked={toStock} onChange={e => setToStock(e.target.checked)} />
              Not in stock: also add &ldquo;{entry.description.trim()}&rdquo; to {stockCompany!.name}&rsquo;s stock list for next time
            </label>
          )}
          {stockNote && <p role="status" className="text-xs" style={{ color: stockNote.ok ? "#1fae7a" : "#f87171" }}>{stockNote.text}</p>}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: "var(--psg-muted)" }}>
            {entry.section && <span>Units: {unitsFor(entry.section, entry.kind || null).join(", ")}</span>}
            {inStock && <span style={{ color: num(entry.quantity) > inStock.quantity ? "#fbbf24" : undefined }}>{qtyFmt(inStock.quantity)} {inStock.unit} in stock{num(entry.quantity) > inStock.quantity ? ": not enough for this quantity" : ""}</span>}
            {entry.unitCost.trim() && !entry.unitPrice.trim() && <span>Price left blank = cost + {Number(markup) || 0}% ({gbp(priced(num(entry.unitCost)))})</span>}
            <span className="ml-auto">&ldquo;Our cost&rdquo; and margin never appear on the PDF. Enter adds the line.</span>
          </div>
        </form>
      </div>

      {/* Running totals, always in view while building the quote */}
      <div className="sticky bottom-0 z-20 rounded-lg border px-4 py-2.5 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm shadow-xl" style={{ ...card, backgroundColor: "var(--psg-card-bg)" }} aria-label="Running totals">
        <span><span style={{ color: "var(--psg-muted)" }}>Lines </span><span className="text-white tabular-nums">{liveLines.length}</span></span>
        <span><span style={{ color: "var(--psg-muted)" }}>Our cost </span><span className="text-white tabular-nums">{gbp(t.cost)}</span></span>
        <span><span style={{ color: "var(--psg-muted)" }}>Price </span><span className="text-white tabular-nums font-semibold">{gbp(t.net)}</span></span>
        <span><span style={{ color: "var(--psg-muted)" }}>Margin </span><span className="tabular-nums font-semibold" style={{ color: t.margin < 0 ? "#f87171" : "#1fae7a" }}>{gbp(t.margin)}{t.marginPct != null ? ` · ${Math.round(t.marginPct)}%` : ""}</span></span>
        <span className="ml-auto"><span style={{ color: "var(--psg-muted)" }}>Total inc VAT </span><span className="text-white tabular-nums font-semibold">{gbp(t.gross)}</span></span>
        {dirty && <button type="button" onClick={() => put()} disabled={saving} className="text-white px-3 py-1 rounded text-xs font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>{saving ? "Saving…" : "Save"}</button>}
      </div>

      <div className="grid md:grid-cols-[2fr_1fr] gap-5">
        <div className="space-y-3">
          <div><label htmlFor="q-terms" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Terms (on the PDF)</label>
            <textarea id="q-terms" rows={4} className={inp} style={inpStyle} value={head.terms} onChange={e => setH({ terms: e.target.value })} placeholder="e.g. Fee payable 30% on signing, 40% at fit-up, 30% on opening." /></div>
          <div><label htmlFor="q-notes" className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Internal notes (not on the PDF)</label>
            <textarea id="q-notes" rows={2} className={inp} style={inpStyle} value={head.internalNotes} onChange={e => setH({ internalNotes: e.target.value })} /></div>
        </div>
        <div className="rounded-lg border p-4 text-sm space-y-1.5 self-start" style={card}>
          {[["Our cost", t.cost], ["Price (ex VAT)", t.net], [`VAT ${Number(head.vatRate) || 0}%`, t.vat]].map(([l, v]) => (
            <div key={l as string} className="flex justify-between"><span style={{ color: "var(--psg-muted)" }}>{l}</span><span className="text-white tabular-nums">{gbp(v as number)}</span></div>
          ))}
          <div className="flex justify-between border-t pt-1.5 font-semibold" style={{ borderColor: "var(--psg-card-border)" }}><span className="text-white">Total</span><span className="text-white tabular-nums">{gbp(t.gross)}</span></div>
          {leftOut > 0 && <div className="flex justify-between text-xs" style={{ color: "#fbbf24" }}><span>Items left out (not in totals)</span><span className="tabular-nums">{gbp(leftOut)}</span></div>}
          <fieldset className="pt-2 text-xs flex flex-col gap-1" style={{ color: "var(--psg-muted)" }}>
            <legend className="mb-1">On the client&apos;s PDF</legend>
            <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="pdf-detail" checked={head.pdfDetail === "items"} onChange={() => setH({ pdfDetail: "items" })} />One price per item (each section)</label>
            <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="pdf-detail" checked={head.pdfDetail !== "items"} onChange={() => setH({ pdfDetail: "lines" })} />Full breakdown (every line)</label>
            {head.pdfDetail !== "items" && <label className="flex items-center gap-2 cursor-pointer mt-1"><input type="checkbox" checked={head.showSubtotals} onChange={e => setH({ showSubtotals: e.target.checked })} />Show section subtotals</label>}
            {/* the company's T&Cs page at the back (16 Dec 2026) */}
            {q.entity?.quoteTerms?.trim()
              ? <label className="flex items-center gap-2 cursor-pointer mt-1"><input type="checkbox" checked={!head.leaveOutTerms} onChange={e => setH({ leaveOutTerms: !e.target.checked })} />Terms and conditions page at the back</label>
              : null}
            {/* a title page in front (16 Dec 2026) */}
            <label className="flex items-center gap-2 cursor-pointer mt-1"><input type="checkbox" checked={head.titlePage} onChange={e => setH({ titlePage: e.target.checked })} />Title page in front</label>
            {head.titlePage && <textarea aria-label="Note on the title page" rows={2} maxLength={1500} className={inp} style={inpStyle} value={head.titleNote}
              onChange={e => setH({ titleNote: e.target.value })} placeholder={`${TITLE_NOTE_DEFAULT} (leave empty for this, or type your own)`} />}
          </fieldset>
          <div className="flex justify-between pt-1.5"><span style={{ color: "var(--psg-muted)" }}>Margin</span>
            <span className="tabular-nums font-semibold" style={{ color: t.margin < 0 ? "#f87171" : "#1fae7a" }}>{gbp(t.margin)}{t.marginPct != null ? ` · ${Math.round(t.marginPct)}%` : ""}</span></div>
        </div>
      </div>

      <div className="flex gap-4 items-center flex-wrap text-sm">
        {tplName === null ? (
          <button type="button" onClick={saveTemplate} className="text-blue-400">Save as template</button>
        ) : (
          <form onSubmit={confirmTemplate} className="flex gap-2 items-center">
            <input aria-label="Template name" autoFocus className={inp} style={{ ...inpStyle, width: 280 }} value={tplName} onChange={e => setTplName(e.target.value)} />
            <button type="submit" className="text-white px-3 py-1.5 rounded text-sm" style={{ backgroundColor: "var(--psg-blue)" }}>Save template</button>
            <button type="button" onClick={() => setTplName(null)} style={{ color: "var(--psg-muted)" }}>Cancel</button>
          </form>
        )}
        {q.opportunity && <Link href="/bd" className="text-blue-400">Deal: {q.opportunity.title}</Link>}
        {q.client && <Link href={`/clients/${q.client.id}`} className="text-blue-400">Client: {q.client.name}</Link>}
        <button type="button" onClick={remove} className="text-red-400 ml-auto">Delete quote</button>
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 flex flex-col p-3 sm:p-6" style={{ backgroundColor: "rgba(0,0,0,0.7)" }} role="dialog" aria-modal="true" aria-label="Quote preview"
          onKeyDown={e => { if (e.key === "Escape") closePreview(); }}>
          <div className="flex items-center justify-between gap-3 mb-2">
            <span className="text-white font-semibold">Preview: {q.number}, as the client will see it</span>
            <div className="flex gap-2">
              <a href={preview} target="_blank" rel="noopener" className="px-3 py-1.5 rounded text-sm border text-white" style={{ borderColor: "rgba(255,255,255,0.4)" }}>Open in a new tab</a>
              <button type="button" onClick={pdf} className="text-white px-3 py-1.5 rounded text-sm" style={{ backgroundColor: "var(--psg-blue)" }}>Download PDF</button>
              <button type="button" autoFocus onClick={closePreview} className="px-3 py-1.5 rounded text-sm border text-white" style={{ borderColor: "rgba(255,255,255,0.4)" }}>Close</button>
            </div>
          </div>
          <iframe src={preview} title="Quote preview" className="flex-1 w-full rounded bg-white" />
        </div>
      )}
    </div>
  );
}
