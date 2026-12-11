"use client";
// An event quote's sections (3 Dec 2026). The team names each section however suits the job (an
// area, a department, a day). A section follows the hire's dates or has its own, inside the hire's,
// and its kit is held and charged for its own days. Each section has its kit, its charges (with what
// they cost us), and its total, cost, margin and weight.
import { useEffect, useMemo, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import { hireDays, overlaps, weeksFor } from "@/lib/rentals";
import { input, label as lbl, muted } from "@/lib/twsUi";
import LineEditor, { type EditLine } from "./LineEditor";
import KitPicker from "./KitPicker";
import KitBrowser, { isKitDrag, readKitDrop } from "./KitBrowser";
import { addWithAccessories, setMainQuantity, withItsAccessories, type AccessoriesOf } from "@/lib/rentalAccessories";
import { gbp, type Product, type Pkg } from "./format";
import CrewLineRow, { blankCrewLine, type CrewLineForm, type CrewRatePick } from "./CrewLineRow";
import type { LineCap } from "./CrewCapacity";

export type SecForm = { id?: number; name: string; ownDates: boolean; outDate: string; returnDate: string; chargeDays: string; chargeWeeks?: string };
// travel: a crew job's mileage (8 Dec 2026): quantity is the miles, priced and costed a mile; its description "Travel" or "Travel: <note>"
export type ChargeForm = { description: string; quantity: string; unitPrice: string; unitCost: string; section: number | null; crew?: CrewLineForm; travel?: { note: string } };
export type SecLine = EditLine & { section?: number | null };
export type Group = { sectionId: number | null; kit: number; discount: number; charges: number; net: number; cost: number; margin: number; marginPct: number | null; weightKg: number };
export type CrewCharge = { description: string; quantity: number; unitPrice: number; unitCost?: number | null; section: number | null; crewRole?: string | null; note?: string };

export const blankSection = (name: string): SecForm => ({ name, ownDates: false, outDate: "", returnDate: "", chargeDays: "", chargeWeeks: "" });
const validOwn = (s: SecForm) => s.ownDates && !!s.outDate && !!s.returnDate && s.returnDate >= s.outDate;
export type HireWindow = { outDate: string; returnDate: string; days: number; weeks: number; basis: string | null };
const typed = (v: string | undefined) => (v != null && v.trim() !== "" ? Math.max(0, Number(v) || 0) : null);
/** A section's dates (its own when they're set, else the hire's) and the days and weeks its kit is
 *  charged for: as typed, else its own days (in whole weeks), else the hire's. */
export function windowOf(s: SecForm | undefined, hire: HireWindow) {
  const own = !!s && validOwn(s);
  const days = typed(s?.chargeDays) ?? (own ? hireDays(s!.outDate, s!.returnDate) : hire.days);
  const weeks = typed(s?.chargeWeeks) ?? (own || typed(s?.chargeDays) != null ? weeksFor(days) : hire.weeks);
  return own ? { outDate: s!.outDate, returnDate: s!.returnDate, days, weeks } : { outDate: hire.outDate, returnDate: hire.returnDate, days, weeks };
}
export const marginText = (g: Pick<Group, "margin" | "marginPct">) => `${gbp(g.margin)}${g.marginPct != null ? ` (${g.marginPct}%)` : ""}`;
export const kg = (n: number) => `${n.toLocaleString("en-GB", { maximumFractionDigits: 1 })} kg`;

type Props = {
  S: string; hireId?: number; closed: boolean;
  hire: HireWindow;
  products: Product[]; packages: Pkg[]; free: Map<number, number> | null;
  sections: SecForm[]; lines: SecLine[]; charges: ChargeForm[]; crewCharges: CrewCharge[]; groups: Group[]; crewRates: CrewRatePick[];
  capOf?: (c: ChargeForm) => LineCap | null; // the crew line's staffing box
  onChange: (p: { sections?: SecForm[]; lines?: SecLine[]; charges?: ChargeForm[] }) => void;
};

export default function SectionsEditor({ S, hireId, closed, hire, products, packages, free, sections, lines, charges, crewCharges, groups, crewRates, capOf, onChange }: Props) {
  // What's free over each section's own dates (sections on the hire's dates use the hire's lookup)
  const [freeBy, setFreeBy] = useState<Record<string, Map<number, number>>>({});
  const keys = useMemo(() => [...new Set(sections.filter(validOwn).map(s => `${s.outDate}|${s.returnDate}`))].sort(), [sections]);
  useEffect(() => {
    const t = setTimeout(async () => {
      const next: Record<string, Map<number, number>> = {};
      for (const k of keys) {
        const [from, to] = k.split("|");
        const r = await fetch(`${S}/availability?from=${from}&to=${to}${hireId ? `&exclude=${hireId}` : ""}`);
        if (r.ok) next[k] = new Map(((await r.json()) as { products: { id: number; free: number }[] }).products.map(p => [p.id, p.free]));
      }
      setFreeBy(next);
    }, 300);
    return () => clearTimeout(t);
  }, [keys.join(","), S, hireId]); // eslint-disable-line react-hooks/exhaustive-deps

  const win = (i: number | null | undefined) => windowOf(i != null ? sections[i] : undefined, hire);
  const freeFor = (i: number) => (closed ? null : validOwn(sections[i]) ? freeBy[`${sections[i].outDate}|${sections[i].returnDate}`] ?? null : free);
  // The whole hire's need for a product on a section's days: every section whose dates overlap counts
  const needOf = (i: number) => (pid: number) => {
    const w = win(i);
    return lines.filter(l => l.productId === pid && overlaps(win(l.section).outDate, win(l.section).returnDate, w.outDate, w.returnDate)).reduce((a, l) => a + l.quantity, 0);
  };

  // One picker for the whole quote: kit goes into the chosen section until another is picked
  const [target, setTarget] = useState(0);
  const tgt = Math.min(target, Math.max(0, sections.length - 1));
  const accOf: AccessoriesOf = pid => products.find(p => p.id === pid)?.accessories ?? [];
  const addInto = (sec: number, items: { productId: number; quantity: number }[]) => {
    let group = lines.filter(l => l.section === sec);
    for (const it of items) group = addWithAccessories(group, it.productId, it.quantity, accOf, { section: sec });
    setLinesOf(sec, group);
  };
  // Move the n-th kit line of one section into another, with its accessories (merging with the same
  // product there if both are at the list price)
  const moveLine = (from: number, n: number, to: number) => {
    if (from === to) return;
    const src = lines.filter(l => l.section === from);
    const l = src[n];
    if (!l || l.accessoryOf != null) return; // accessories go with their product
    const take = new Set(withItsAccessories(src, n).map(j => src[j]));
    const plain = (x: SecLine) => x.unitPrice == null && !x.discountPct && x.dayRate === undefined && x.weekRate === undefined;
    let dest = lines.filter(x => x.section === to);
    const k = dest.findIndex(x => x.productId === l.productId && x.accessoryOf == null && plain(x) && plain(l));
    if (k >= 0) dest = setMainQuantity(dest, k, dest[k].quantity + l.quantity, accOf);
    else dest = [...dest, ...[...take].map(x => ({ ...x, section: to }))];
    onChange({ lines: [...lines.filter(x => x.section !== from && x.section !== to), ...src.filter(x => !take.has(x)), ...dest] });
  };
  const [over, setOver] = useState<number | null>(null);
  const dropProps = (i: number) => ({
    onDragOver: (e: React.DragEvent) => {
      const line = e.dataTransfer.types.includes("application/x-kit-line"), kit = isKitDrag(e);
      if (line || kit) { e.preventDefault(); e.dataTransfer.dropEffect = line ? "move" : "copy"; if (over !== i) setOver(i); }
    },
    onDragLeave: (e: React.DragEvent) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOver(null); },
    onDrop: (e: React.DragEvent) => {
      setOver(null);
      // From the kit list down the side: add it here
      const kit = readKitDrop(e);
      if (kit) {
        e.preventDefault();
        if ("productId" in kit) addInto(i, [{ productId: kit.productId, quantity: 1 }]);
        else { const k = packages.find(x => x.id === kit.packageId); if (k) addInto(i, k.items); }
        setTarget(i);
        return;
      }
      const raw = e.dataTransfer.getData("application/x-kit-line");
      if (!raw) return;
      e.preventDefault();
      try { const d = JSON.parse(raw) as { from: number; index: number }; moveLine(d.from, d.index, i); } catch { /* not ours */ }
    },
  });
  const names = sections.map((s, i) => s.name || `Section ${i + 1}`);

  const setSec = (i: number, patch: Partial<SecForm>) => onChange({ sections: sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const setLinesOf = (i: number, next: EditLine[]) =>
    onChange({ lines: sections.flatMap((_, j) => (j === i ? next.map(l => ({ ...l, section: i })) : lines.filter(l => l.section === j))).concat(lines.filter(l => l.section == null || l.section >= sections.length)) });
  const setCharge = (k: number, patch: Partial<ChargeForm>) => onChange({ charges: charges.map((c, j) => (j === k ? { ...c, ...patch } : c)) });
  // Swap two sections, keeping each one's kit and charges with it
  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= sections.length) return;
    const re = (x: number | null | undefined) => (x === i ? j : x === j ? i : x ?? null);
    const next = [...sections]; [next[i], next[j]] = [next[j], next[i]];
    onChange({ sections: next, lines: lines.map(l => ({ ...l, section: re(l.section) })), charges: charges.map(c => ({ ...c, section: re(c.section) })) });
  };
  async function remove(i: number) {
    const n = lines.filter(l => l.section === i).length + charges.filter(c => c.section === i).length;
    const s = sections[i];
    if (n && !(await confirmDialog(`Remove ${s.name || "this section"} and the ${n} line${n === 1 ? "" : "s"} in it?`, { confirmLabel: "Remove", danger: true }))) return;
    const re = (x: number | null | undefined) => (x == null ? null : x > i ? x - 1 : x);
    onChange({
      sections: sections.filter((_, j) => j !== i),
      lines: lines.filter(l => l.section !== i).map(l => ({ ...l, section: re(l.section) })),
      charges: charges.filter(c => c.section !== i).map(c => ({ ...c, section: re(c.section) })),
    });
  }

  const chargeRows = (sec: number | null) => (
    <>
      {charges.map((c, k) => (c.section === sec && c.crew ? (
        <CrewLineRow key={k} c={c} rates={crewRates} cap={capOf?.(c)} listId={`crew-roles-${sec ?? "x"}-${k}`} onChange={p => setCharge(k, p)} onRemove={() => onChange({ charges: charges.filter((_, j) => j !== k) })} />
      ) : c.section === sec ? (
        <div key={k} className="flex gap-2 items-center flex-wrap">
          <input aria-label="Charge description" style={{ ...input, flex: 1, minWidth: 160 }} placeholder="e.g. Delivery, Rigging labour, Generator fuel" value={c.description} onChange={e => setCharge(k, { description: e.target.value })} />
          <input aria-label="Charge quantity" style={{ ...input, width: 60 }} inputMode="decimal" value={c.quantity} onChange={e => setCharge(k, { quantity: e.target.value })} />
          <label className="flex items-center gap-1 text-xs" style={muted}>£ each<input aria-label="Charge price each" style={{ ...input, width: 84 }} inputMode="decimal" value={c.unitPrice} onChange={e => setCharge(k, { unitPrice: e.target.value })} /></label>
          <label className="flex items-center gap-1 text-xs" style={muted}>costs us<input aria-label="Charge cost each" style={{ ...input, width: 84 }} inputMode="decimal" placeholder="0" value={c.unitCost} onChange={e => setCharge(k, { unitCost: e.target.value })} /></label>
          <span className="text-sm font-bold w-20 text-right">{gbp((Number(c.quantity) || 0) * (Number(c.unitPrice) || 0))}</span>
          <button type="button" onClick={() => onChange({ charges: charges.filter((_, j) => j !== k) })} className="text-xs font-semibold px-1" style={{ color: "var(--tws-bad-ink)" }}>Remove</button>
        </div>
      ) : null))}
      {crewCharges.filter(c => c.section === sec).map((c, k) => (
        <div key={`crew${k}`} className="flex gap-2 items-center flex-wrap text-sm">
          <span className="flex-1 min-w-[160px]">{c.description} <span style={muted}>· {c.note ?? (c.crewRole ? "quoted crew, now a crew job below" : "from the crew booked")}{c.unitCost != null ? `, costs us ${gbp(c.unitCost)} each` : ""}</span></span>
          <span>{c.quantity} × {gbp(c.unitPrice)}</span><span className="font-bold w-20 text-right">{gbp(c.quantity * c.unitPrice)}</span>
        </div>
      ))}
    </>
  );

  const loose = charges.some(c => c.section == null) || crewCharges.some(c => c.section == null);
  const looseGroup = groups.find(g => g.sectionId == null);
  const side = !closed && sections.length > 0;
  const addPkg = packages.length ? (id: number) => { const k = packages.find(x => x.id === id); if (k) addInto(tgt, k.items); } : undefined;
  return (
    <div className={side ? "grid gap-4 items-start lg:grid-cols-[minmax(15rem,19rem)_minmax(0,1fr)]" : ""}>
    {side && (
      <div className="lg:sticky lg:top-2 min-w-0">
        <KitBrowser products={products} packages={packages} free={freeFor(tgt)} usedOf={needOf(tgt)}
          onAdd={(pid, n) => addInto(tgt, [{ productId: pid, quantity: n }])} onAddPackage={addPkg} into={names[tgt]} />
      </div>
    )}
    <div className="flex flex-col gap-4 min-w-0" aria-label="Sections">
      {side && (
        <div className="sticky z-10" style={{ top: 0 }}>
          <KitPicker products={products} packages={packages} free={freeFor(tgt)} usedOf={needOf(tgt)}
            onAdd={(pid, n) => addInto(tgt, [{ productId: pid, quantity: n }])}
            onAddPackage={addPkg} noBrowse
            sections={names} target={tgt} onTarget={setTarget} withAccessories />
        </div>
      )}
      {sections.map((s, i) => {
        const w = win(i), g = groups.find(x => x.sectionId === i), id = `sec${i}`;
        const own = s.ownDates && s.outDate && s.returnDate && s.returnDate < s.outDate;
        return (
          <section key={i} aria-label={`Section ${s.name || i + 1}`} className="flex flex-col gap-3 p-3" {...(closed ? {} : dropProps(i))}
            style={{ border: over === i ? "2px dashed var(--tws-accent)" : "1px solid var(--tws-line)", borderLeft: "4px solid var(--tws-accent)", ...(tgt === i && !closed ? { boxShadow: "inset 0 0 0 1px var(--tws-accent)" } : {}) }}>
            <div className="flex gap-2 items-end flex-wrap">
              <div className="flex-1 min-w-[180px]"><label style={lbl} htmlFor={`${id}-name`}>Section {i + 1}</label>
                <input id={`${id}-name`} style={input} maxLength={80} required value={s.name} placeholder="e.g. Main stage, Lobby, Sound, Day 2" onChange={e => setSec(i, { name: e.target.value })} /></div>
              <label className="flex items-center gap-1.5 text-sm pb-2"><input type="checkbox" checked={s.ownDates}
                onChange={e => setSec(i, e.target.checked ? { ownDates: true, outDate: s.outDate || hire.outDate, returnDate: s.returnDate || hire.returnDate } : { ownDates: false })} /> Its own dates</label>
              <div className="flex gap-2 pb-2 text-xs font-semibold">
                <button type="button" disabled={i === 0} aria-label={`Move ${s.name || "section"} up`} onClick={() => move(i, -1)} style={{ color: "var(--tws-accent-ink)", opacity: i === 0 ? 0.35 : 1 }}>↑</button>
                <button type="button" disabled={i === sections.length - 1} aria-label={`Move ${s.name || "section"} down`} onClick={() => move(i, 1)} style={{ color: "var(--tws-accent-ink)", opacity: i === sections.length - 1 ? 0.35 : 1 }}>↓</button>
                <button type="button" onClick={() => remove(i)} style={{ color: "var(--tws-bad-ink)" }}>Remove section</button>
              </div>
            </div>
            {s.ownDates ? (
              <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
                <div><label style={lbl} htmlFor={`${id}-out`}>Its kit goes out</label><input id={`${id}-out`} type="date" style={input} min={hire.outDate} max={hire.returnDate} value={s.outDate} onChange={e => setSec(i, { outDate: e.target.value })} /></div>
                <div><label style={lbl} htmlFor={`${id}-back`}>Comes back</label><input id={`${id}-back`} type="date" style={input} min={s.outDate || hire.outDate} max={hire.returnDate} value={s.returnDate} onChange={e => setSec(i, { returnDate: e.target.value })} /></div>
                <div><label style={lbl} htmlFor={`${id}-days`}>Days charged</label><input id={`${id}-days`} style={input} inputMode="decimal" placeholder={validOwn(s) ? String(hireDays(s.outDate, s.returnDate)) : ""} value={s.chargeDays} onChange={e => setSec(i, { chargeDays: e.target.value })} /></div>
                <div><label style={lbl} htmlFor={`${id}-weeks`}>Weeks charged</label><input id={`${id}-weeks`} style={input} inputMode="decimal" placeholder={String(weeksFor(w.days))} value={s.chargeWeeks ?? ""} onChange={e => setSec(i, { chargeWeeks: e.target.value })} /></div>
                {own && <p className="col-span-full text-xs" style={{ color: "var(--tws-bad-ink)" }}>Its kit can&apos;t come back before it goes out.</p>}
              </div>
            ) : <p className="text-xs" style={muted}>On the hire&apos;s dates: {hire.basis === "week" ? `${w.weeks} week${w.weeks === 1 ? "" : "s"}` : `${w.days} day${w.days === 1 ? "" : "s"}`} charged.</p>}
            <fieldset disabled={closed} className="contents">
              <LineEditor products={products} packages={packages} lines={lines.filter(l => l.section === i)} free={freeFor(i)} needOf={needOf(i)} pricing={{ days: w.days, weeks: w.weeks, basis: hire.basis }}
                onChange={next => setLinesOf(i, next)} label={`Kit in ${s.name || `section ${i + 1}`}`} noPicker accessories
                moveTo={sections.length > 1 ? { options: names.map((n, j) => ({ value: j, label: n })).filter(o => o.value !== i), onMove: (n, to) => moveLine(i, n, to) } : undefined}
                drag={sections.length > 1 ? { from: i } : undefined} />
              {tgt !== i && sections.length > 1 && <button type="button" className="self-start text-xs font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setTarget(i)}>Add kit into {names[i]}</button>}
            </fieldset>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">Charges in {s.name || `section ${i + 1}`}</span>
              {chargeRows(i)}
              <div className="flex gap-4 flex-wrap">
                <button type="button" className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }}
                  onClick={() => onChange({ charges: [...charges, blankCrewLine(i)] })}>+ Add crew</button>
                <button type="button" className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }}
                  onClick={() => onChange({ charges: [...charges, { description: "", quantity: "1", unitPrice: "", unitCost: "", section: i }] })}>+ Add a charge (transport, fees, expenses…)</button>
              </div>
            </div>
            {g && (
              <p className="text-sm flex flex-wrap gap-x-4 gap-y-1 pt-2" style={{ borderTop: "1px solid var(--tws-line)" }} aria-label={`${s.name || "Section"} totals`}>
                <span>Total <strong>{gbp(g.net)}</strong></span>
                <span style={muted}>Costs us {gbp(g.cost)}</span>
                <span>Margin <strong>{marginText(g)}</strong></span>
                {g.weightKg > 0 && <span style={muted}>Weight {kg(g.weightKg)}</span>}
              </p>
            )}
          </section>
        );
      })}
      {loose && (
        <section aria-label="Not in a section" className="flex flex-col gap-2 p-3" style={{ border: "1px dashed var(--tws-line)" }}>
          <span className="text-sm font-semibold">Not in a section <span className="font-normal" style={muted}>· e.g. damage charges, or crew jobs not put in a section</span></span>
          {chargeRows(null)}
          {looseGroup && <p className="text-sm" style={muted}>Total {gbp(looseGroup.net)} · costs us {gbp(looseGroup.cost)} · margin {marginText(looseGroup)}</p>}
        </section>
      )}
      <button type="button" className="self-start text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => onChange({ sections: [...sections, blankSection("")] })}>+ Add a section</button>
    </div>
    </div>
  );
}
