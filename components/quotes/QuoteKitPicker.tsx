"use client";
// The kit picker on sales quotes (5 Dec 2026), like the one on hire quotes: search as you type
// ("12 source 4" sets the quantity too), arrow to a match, Enter adds it; or browse by category.
// Two sources: PSG Rentals hire kit (priced for the days typed, accessories added free under it)
// and the quote company's own stock (cost + markup). Lines go into the item chosen in the Add a line bar.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { splitQty, searchKit } from "@/lib/kitSearch";
import { hireKitLines, stockLine, clampDays, type SalesLine } from "@/lib/salesKit";
import { rateFor } from "@/lib/rentals";

type HireP = { id: number; name: string; category: string | null; manufacturer: string | null; model: string | null; dayRate: number | null; weekRate: number | null; inService: number; accessories: { productId: number; quantity: number }[] };
type StockI = { id: number; name: string; unit: string; quantity: number; unitCost: number | null; section: string | null };
type Data = { hire: { company: string; products: HireP[] }[]; stock: StockI[] };
type Pickable = { key: string; name: string; category: string | null; manufacturer?: string | null; model?: string | null; detail: string };

const inp = "w-full rounded px-2 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const gbp = (n: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(n);
const qtyFmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, ""));

export default function QuoteKitPicker({ entityId, companyName, section, markup, onAdd }: {
  entityId: string; companyName: string | null; section: string; markup: number;
  onAdd: (lines: SalesLine[]) => void;
}) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [source, setSource] = useState<"hire" | "stock">("hire");
  const [days, setDays] = useState("1");
  const [q, setQ] = useState("");
  const [qty, setQty] = useState("1");
  const [active, setActive] = useState(0);
  const [listOpen, setListOpen] = useState(false);
  const [browse, setBrowse] = useState(false);
  const [filter, setFilter] = useState("");
  const [browseQty, setBrowseQty] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const ctl = new AbortController();
    fetch(`/api/quotes/kit${entityId ? `?entityId=${entityId}` : ""}`, { signal: ctl.signal })
      .then(r => (r.ok ? r.json() : Promise.reject())).then((d: Data) => { setData(d); setFailed(false); })
      .catch(e => { if ((e as Error)?.name !== "AbortError") setFailed(true); });
    return () => ctl.abort();
  }, [open, entityId]);

  const hire = useMemo(() => (data?.hire ?? []).flatMap(c => c.products), [data]);
  const hireById = useMemo(() => new Map(hire.map(p => [p.id, p])), [hire]);
  const stockById = useMemo(() => new Map((data?.stock ?? []).map(s => [s.id, s])), [data]);
  const d = clampDays(parseInt(days) || 1);
  const items: Pickable[] = useMemo(() => source === "hire"
    ? hire.map(p => ({
      key: `h${p.id}`, name: p.name, category: p.category, manufacturer: p.manufacturer, model: p.model,
      detail: `${p.dayRate != null || p.weekRate != null ? `${gbp(rateFor(d, p.dayRate, p.weekRate))} each for ${d} day${d === 1 ? "" : "s"}` : "no rate yet"} · ${p.inService} in service${p.accessories.length ? ` · with ${p.accessories.length} accessor${p.accessories.length === 1 ? "y" : "ies"}` : ""}`,
    }))
    : (data?.stock ?? []).map(s => ({
      key: `s${s.id}`, name: s.name, category: s.section,
      detail: `${qtyFmt(s.quantity)} ${s.unit} in stock${s.unitCost != null ? ` · cost ${gbp(s.unitCost)}/${s.unit}` : " · no cost yet"}`,
    })), [source, hire, data, d]);

  const { qty: typedQty, text } = splitQty(q);
  const hits = useMemo(() => searchKit(items, text), [items, text]);
  const groups = useMemo(() => {
    const w = filter.toLowerCase().split(/\s+/).filter(Boolean);
    const m = new Map<string, Pickable[]>();
    for (const p of items) {
      const hay = [p.name, p.category, p.manufacturer, p.model].filter(Boolean).join(" ").toLowerCase();
      if (w.length && !w.every(x => hay.includes(x))) continue;
      const c = p.category?.trim() || "Other";
      m.set(c, [...(m.get(c) ?? []), p]);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [items, filter]);

  const into = section.trim() ? ` to ${section.trim()}` : "";
  function add(p: Pickable, n: number) {
    const id = Number(p.key.slice(1));
    if (p.key[0] === "h") {
      const prod = hireById.get(id);
      if (!prod) return;
      const lines = hireKitLines(prod, n, d, pid => hireById.get(pid)?.name ?? null, section);
      onAdd(lines);
      const short = n > prod.inService ? ` · only ${prod.inService} in service, check availability with Rentals` : "";
      setNote(`Added ${n} × ${prod.name} for ${d} day${d === 1 ? "" : "s"}${lines.length > 1 ? ` and its ${lines.length - 1} accessor${lines.length === 2 ? "y" : "ies"}` : ""}${into}${short}`);
    } else {
      const s = stockById.get(id);
      if (!s) return;
      onAdd([stockLine(s, n, markup, section)]);
      setNote(`Added ${n} ${s.unit} of ${s.name}${into}${n > s.quantity ? ` · more than the ${qtyFmt(s.quantity)} in stock` : ""}${s.unitCost == null ? " · it has no cost yet, so set the price" : ""}`);
    }
  }
  function pick(p: Pickable | undefined) {
    if (!p) return;
    add(p, typedQty ?? Math.max(1, Math.min(10_000, parseInt(qty) || 1)));
    setQ(""); setQty("1"); setActive(0); setListOpen(false);
    box.current?.focus();
  }
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setListOpen(true); setActive(a => Math.min(hits.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(a => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); pick(hits[active]); }
    else if (e.key === "Escape") setListOpen(false);
  };

  if (!open) return (
    <div className="border-t px-3 py-2" style={{ borderColor: "var(--psg-card-border)" }}>
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-blue-400">＋ Pick from hire kit or stock</button>
    </div>
  );

  const listId = `${uid}-list`;
  const showList = listOpen && hits.length > 0;
  const tab = (k: "hire" | "stock", label: string) => (
    <button type="button" role="radio" aria-checked={source === k} onClick={() => { setSource(k); setQ(""); setFilter(""); setNote(""); }}
      className="text-xs font-semibold px-2.5 py-1.5 rounded border"
      style={source === k ? { backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "var(--nl-accent-ink, #fff)" } : { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{label}</button>
  );
  return (
    <section className="border-t p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "rgba(91,141,239,0.04)" }} aria-label="Pick from hire kit or stock">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-white mr-1">Pick{into || " into the quote"}</span>
        <div role="radiogroup" aria-label="Where from" className="flex gap-1.5">
          {tab("hire", "PSG Rentals hire kit")}
          {tab("stock", companyName ? `${companyName} stock` : "Our stock")}
        </div>
        {source === "hire" && (
          <label className="text-xs flex items-center gap-1.5" style={muted}>Days charged
            <input aria-label="Days charged for hire kit" inputMode="numeric" className={inp} style={{ ...inpStyle, width: 56 }} value={days} onChange={e => setDays(e.target.value.replace(/[^\d]/g, "").slice(0, 3))} /></label>
        )}
        <button type="button" onClick={() => setOpen(false)} className="ml-auto text-xs" style={muted}>Close</button>
      </div>
      {failed && <p role="alert" className="text-xs" style={{ color: "#f87171" }}>Couldn&apos;t load the kit and stock lists. Check your connection and try again.</p>}
      {!data && !failed && <p className="text-xs" style={muted}>Loading…</p>}
      {data && source === "stock" && !entityId && <p className="text-xs" style={muted}>Choose the quote&apos;s company above to pick from its stock.</p>}
      {data && !items.length && (source === "hire" || entityId) && <p className="text-xs" style={muted}>{source === "hire" ? "No hire kit yet." : "Nothing on this company's stock list yet."}</p>}
      {data && items.length > 0 && (<>
        <div className="flex gap-2 items-start flex-wrap">
          <input aria-label="Quantity to add" inputMode="numeric" className={inp} style={{ ...inpStyle, width: 64 }} value={typedQty != null ? String(typedQty) : qty}
            disabled={typedQty != null} onChange={e => setQty(e.target.value.replace(/[^\d]/g, "").slice(0, 5))} />
          <div className="relative flex-1 min-w-[200px]">
            <input ref={box} role="combobox" aria-expanded={showList} aria-controls={listId} aria-autocomplete="list"
              aria-activedescendant={showList ? `${uid}-o${active}` : undefined} aria-label={`Search ${source === "hire" ? "hire kit" : "stock"} to add${into}`}
              className={inp} style={inpStyle} autoComplete="off" placeholder={source === "hire" ? "Search hire kit: e.g. cloud, or 12 source 4" : "Search stock: e.g. ply 18, or 6 mdf"} value={q}
              onChange={e => { setQ(e.target.value); setActive(0); setListOpen(true); }} onKeyDown={onKey}
              onFocus={() => setListOpen(true)} onBlur={() => setTimeout(() => setListOpen(false), 150)} />
            {showList && (
              <ul id={listId} role="listbox" aria-label="Matches" className="absolute left-0 right-0 z-30 mt-1 rounded border shadow-xl max-h-72 overflow-auto text-xs" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
                {hits.map((p, i) => (
                  <li key={p.key} id={`${uid}-o${i}`} role="option" aria-selected={i === active} onMouseDown={e => { e.preventDefault(); pick(p); }} onMouseEnter={() => setActive(i)}
                    className="px-2 py-1.5 cursor-pointer flex justify-between gap-3" style={i === active ? { backgroundColor: "rgba(255,255,255,0.1)" } : undefined}>
                    <span className="text-white truncate">{p.name}{p.category && <span style={muted}> · {p.category}</span>}</span>
                    <span className="shrink-0" style={muted}>{p.detail}</span>
                  </li>
                ))}
              </ul>
            )}
            {listOpen && text && !hits.length && <p className="text-xs mt-1" style={muted}>Nothing matches “{text}”.</p>}
          </div>
          <button type="button" onClick={() => setBrowse(b => !b)} aria-expanded={browse} className="border px-3 py-1.5 rounded text-sm text-white" style={{ borderColor: "var(--psg-card-border)" }}>{browse ? "Hide categories" : "Browse by category"}</button>
        </div>
        {browse && (
          <div className="space-y-1.5">
            <input aria-label="Filter the list" className={inp} style={{ ...inpStyle, maxWidth: 320 }} placeholder="Filter the list" value={filter} onChange={e => setFilter(e.target.value)} />
            <div className="flex flex-col gap-1 max-h-[24rem] overflow-auto pr-1">
              {groups.map(([c, ps]) => (
                <details key={c} open={!!filter || groups.length === 1} className="rounded border" style={{ borderColor: "var(--psg-card-border)" }}>
                  <summary className="cursor-pointer px-2 py-1.5 text-sm font-semibold text-white">{c} <span className="font-normal" style={muted}>({ps.length})</span></summary>
                  <ul>
                    {ps.map(p => {
                      const n = Math.max(1, Math.min(10_000, parseInt(browseQty[p.key] ?? "1") || 1));
                      return (
                        <li key={p.key} className="flex items-center gap-2 px-2 py-1 text-xs flex-wrap border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                          <span className="flex-1 min-w-[140px] text-white">{p.name}</span>
                          <span style={muted}>{p.detail}</span>
                          <input aria-label={`How many ${p.name}`} inputMode="numeric" className={inp} style={{ ...inpStyle, width: 52, padding: "2px 6px" }} value={browseQty[p.key] ?? "1"}
                            onChange={e => setBrowseQty({ ...browseQty, [p.key]: e.target.value.replace(/[^\d]/g, "").slice(0, 5) })} />
                          <button type="button" aria-label={`Add ${n} ${p.name}${into}`} onClick={() => { add(p, n); setBrowseQty({ ...browseQty, [p.key]: "1" }); }}
                            className="text-white px-2.5 py-1 rounded text-xs font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>+ Add</button>
                        </li>
                      );
                    })}
                  </ul>
                </details>
              ))}
              {!groups.length && <p className="text-xs" style={muted}>Nothing matches that.</p>}
            </div>
          </div>
        )}
      </>)}
      <p className="text-xs" role="status" aria-live="polite" style={muted}>{note || (source === "hire"
        ? "Hire kit is priced at its day and week rates for the days charged; accessories come free underneath. Nothing is held: book the hire with Rentals."
        : `Stock is priced at our cost + the markup (${markup}%).`)}</p>
    </section>
  );
}
