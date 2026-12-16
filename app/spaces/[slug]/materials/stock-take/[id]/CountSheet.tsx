"use client";

// A stock take's count sheet (8 Dec 2026, Toby). Scan a QR label (or find an item) and put what's there,
// next to what the Hub expects. A workshop manager then ticks which differences to accept and presses
// Finish, which changes those stock levels; untouched and uncounted items stay as they are.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import type { SpaceTheme } from "@/lib/spaces";
import { fmtDate } from "@/lib/format";
import { NO_SECTION } from "@/lib/stockSections";
import { diffOf, valueOf, takeSummary, type TakeLine } from "@/lib/stockTakeCore";
import ScanBox from "@/components/stock/ScanBox";
import { card, h2, muted, btnSolid, btnLine, input, pageHeader } from "@/lib/twsUi";

type Take = { id: number; number: number; section: string | null; status: string; startedAt: string; sentForCheckAt?: string | null; finishedAt: string | null; applied: number | null; value: number | null; entityId: number; startedBy: { name: string } | null; finishedBy: { name: string } | null };
export type SheetData = { take: Take; lines: TakeLine[]; summary: ReturnType<typeof takeSummary>; canApprove: boolean; checkers?: string | null };
const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
const money = (n: number) => `${n < 0 ? "−" : n > 0 ? "+" : ""}£${Math.abs(n).toFixed(2)}`;
type Show = "to-count" | "counted" | "differences" | "all";

export default function CountSheet({ space, initial }: { space: SpaceTheme; initial: SheetData }) {
  const base = `/spaces/${space.slug}`;
  const router = useRouter();
  const { take, canApprove } = initial;
  const counting = take.status === "counting";
  const [lines, setLines] = useState(initial.lines);
  const [draft, setDraft] = useState<Record<number, string>>({});
  const [show, setShow] = useState<Show>(counting ? "to-count" : "differences");
  const [sec, setSec] = useState("all");
  const [focus, setFocus] = useState<number | null>(null);
  const [review, setReview] = useState(false);
  const [keep, setKeep] = useState<Set<number> | null>(null);
  const [busy, setBusy] = useState(false);
  const refs = useRef<Record<number, HTMLInputElement | null>>({});
  // A scan jumps down to the item; this keeps a "Scan next" button on screen to get back (TWS, 16 Dec 2026)
  const scanArea = useRef<HTMLElement>(null);
  const [scanOff, setScanOff] = useState(false);
  useEffect(() => {
    const el = scanArea.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setScanOff(!e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [counting]);
  const backToScan = () => { scanArea.current?.scrollIntoView({ block: "start", behavior: "smooth" }); document.getElementById("scan-box")?.focus({ preventScroll: true }); };
  const s = takeSummary(lines);
  const sections = useMemo(() => [...new Set(lines.map(l => l.section || NO_SECTION))], [lines]);
  const diffs = lines.filter(l => (diffOf(l) ?? 0) !== 0);
  const chosen = keep ?? new Set(diffs.map(l => l.id));

  const shown = lines.filter(l => (sec === "all" || (l.section || NO_SECTION) === sec) && (
    focus === l.id || show === "all" || (show === "to-count" ? l.counted == null : show === "counted" ? l.counted != null : (diffOf(l) ?? 0) !== 0)));

  async function save(l: TakeLine, raw: string) {
    if (raw === (l.counted == null ? "" : String(l.counted))) return;
    try {
      const r = await fetch(`/api/stock-takes/${take.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "count", lineId: l.id, counted: raw }) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) return alertDialog(x.error ?? "That didn't save");
      setLines(ls => ls.map(y => (y.id === l.id ? x.line : y)));
      setDraft(d => { const n = { ...d }; delete n[l.id]; return n; });
    } catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
  }
  const found = (l: TakeLine) => {
    setFocus(l.id);
    setTimeout(() => { const el = refs.current[l.id]; el?.scrollIntoView({ block: "center" }); el?.focus(); el?.select(); }, 50);
  };
  async function finish() {
    const ids = diffs.filter(l => chosen.has(l.id)).map(l => l.id);
    const value = diffs.filter(l => chosen.has(l.id)).reduce((t, l) => t + valueOf(l), 0);
    if (!(await confirmDialog(`Change ${ids.length} stock level${ids.length === 1 ? "" : "s"} (${money(Math.round(value * 100) / 100)}) and finish stock take ${take.number}? ${s.toCount ? `${s.toCount} item${s.toCount === 1 ? "" : "s"} weren't counted and stay as they are.` : ""}`, { confirmLabel: "Finish" }))) return;
    await act({ action: "finish", lineIds: ids });
  }
  async function act(body: object) {
    setBusy(true);
    try {
      const r = await fetch(`/api/stock-takes/${take.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) return alertDialog(x.error ?? "That didn't work");
      router.push(`${base}/materials/stock-take`); router.refresh();
    } catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  const chip = (on: boolean): React.CSSProperties => on ? { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" } : { background: "var(--tws-ground)", color: "var(--tws-ink)", border: "1px solid var(--tws-line)" };

  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-3">
        <div className="text-[13px]" style={muted}><Link href={base} style={{ color: "var(--tws-accent-ink)" }}>{space.name}</Link> › <Link href={`${base}/materials`} style={{ color: "var(--tws-accent-ink)" }}>Materials &amp; kit</Link> › <Link href={`${base}/materials/stock-take`} style={{ color: "var(--tws-accent-ink)" }}>Stock take</Link> › {take.number}</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Stock take {take.number}: {take.section ?? "everything"}</h1>
        <span className="text-sm" style={muted}>Started by {take.startedBy?.name ?? "someone"} on {fmtDate(take.startedAt)}{!counting ? ` · ${take.status === "done" ? `finished by ${take.finishedBy?.name ?? "someone"}, ${take.applied ?? 0} levels changed` : "cancelled"}` : ""}</span>
      </header>
      <div className="px-4 sm:px-10 pt-6 pb-10 flex flex-col gap-5 max-w-5xl">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {([["Counted", `${s.counted} of ${s.items}`, `${s.toCount} to go`], ["Differences", String(s.differences), `${s.over} more, ${s.short} fewer`], ["Found", money(s.valueOver), "more than expected"], ["Missing", money(s.valueShort), "fewer than expected"]] as const).map(([k, v, line]) => (
            <div key={k} style={{ ...card, padding: 14 }}><div className="text-xs" style={muted}>{k}</div><div style={{ fontSize: 24, fontWeight: 800 }}>{v}</div><div className="text-xs" style={muted}>{line}</div></div>
          ))}
        </div>

        {counting && <section ref={scanArea} style={{ ...card, scrollMarginTop: "calc(env(safe-area-inset-top, 0px) + 12px)" }}><ScanBox items={lines.map(l => ({ ...l, id: l.id }))} onItem={found} /></section>}

        <div className="flex flex-col gap-2">
          <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Show">
            {([["to-count", `To count (${s.toCount})`], ["counted", `Counted (${s.counted})`], ["differences", `Differences (${s.differences})`], ["all", "All"]] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={show === k} onClick={() => { setShow(k); setFocus(null); }} className="text-xs font-bold px-2.5 py-1.5" style={chip(show === k)}>{l}</button>
            ))}
          </div>
          {sections.length > 1 && <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Section">
            {["all", ...sections].map(k => <button key={k} type="button" aria-pressed={sec === k} onClick={() => setSec(k)} className="text-xs font-semibold px-2 py-1" style={chip(sec === k)}>{k === "all" ? "All sections" : k}</button>)}
          </div>}
        </div>

        <section style={{ ...card, padding: 0 }} aria-label="Items">
          {shown.length === 0 ? <p className="text-sm m-0 p-5" style={muted}>{show === "to-count" ? "Everything here is counted." : "Nothing here."}</p> : (
            <ul className="flex flex-col">
              {shown.map((l, n) => {
                const d = diffOf(l), expect = l.counted != null && l.expected != null ? l.expected : l.quantity;
                return (
                  <li key={l.id} className="px-4 py-3 flex gap-3 items-center flex-wrap" style={{ borderTop: n ? "1px solid var(--tws-line-soft)" : "none", background: focus === l.id ? "var(--tws-tint)" : undefined }}>
                    <span className="flex-1 min-w-[12rem] text-sm"><strong>{l.name}</strong> <span style={muted}>{l.code ? `#${l.code} · ` : ""}{l.section || NO_SECTION}</span>
                      {l.countedBy && <span className="block text-xs" style={muted}>Counted by {l.countedBy}</span>}</span>
                    <span className="text-sm tabular-nums" style={muted}>Expected <strong style={{ color: "var(--tws-ink)" }}>{qty(expect)}</strong> {l.unit}</span>
                    {counting ? (
                      <input ref={el => { refs.current[l.id] = el; }} aria-label={`Counted: ${l.name}`} type="number" min="0" step="any" inputMode="decimal" placeholder="Count"
                        value={draft[l.id] ?? (l.counted == null ? "" : String(l.counted))} onChange={e => setDraft(x => ({ ...x, [l.id]: e.target.value }))}
                        onBlur={e => save(l, e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); backToScan(); } }}
                        style={{ ...input, width: 96, fontSize: 16 }} />
                    ) : <span className="text-sm tabular-nums">{l.counted == null ? "Not counted" : `Counted ${qty(l.counted)}`}</span>}
                    <span className="text-sm font-bold tabular-nums w-24 text-right" style={{ color: d == null || d === 0 ? "var(--tws-muted)" : d > 0 ? "var(--tws-good-ink, #15803d)" : "var(--tws-bad-ink)" }}>
                      {d == null ? "" : d === 0 ? "Matches" : `${d > 0 ? "+" : ""}${qty(d)}${l.unitCost != null ? ` · ${money(valueOf(l))}` : ""}`}{l.applied ? " ✓" : ""}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {counting && canApprove && (
          <section style={{ ...card, borderTop: "6px solid var(--tws-char)" }} className="flex flex-col gap-3" aria-label="Finish">
            <h2 style={h2}>Check and finish</h2>
            {!review ? (
              <div className="flex gap-3 flex-wrap">
                <button type="button" onClick={() => setReview(true)} disabled={!s.counted} style={btnSolid}>Check the {s.differences} difference{s.differences === 1 ? "" : "s"}</button>
                <button type="button" disabled={busy} onClick={async () => { if (await confirmDialog(`Cancel stock take ${take.number}? No stock levels change.`, { confirmLabel: "Cancel it", cancelLabel: "Keep counting" })) await act({ action: "cancel" }); }} style={btnLine}>Cancel the stock take</button>
              </div>
            ) : (
              <>
                {diffs.length === 0 ? <p className="text-sm m-0">Everything counted matches. Finishing changes nothing.</p> : (
                  <ul className="flex flex-col">
                    {diffs.map(l => (
                      <li key={l.id} className="py-2 text-sm" style={{ borderTop: "1px solid var(--tws-line-soft)" }}>
                        <label className="flex gap-3 items-center"><input type="checkbox" checked={chosen.has(l.id)} onChange={e => { const n = new Set(chosen); if (e.target.checked) n.add(l.id); else n.delete(l.id); setKeep(n); }} style={{ width: 20, height: 20 }} />
                          <span className="flex-1"><strong>{l.name}</strong> <span style={muted}>expected {qty(l.expected ?? 0)}, counted {qty(l.counted ?? 0)}</span></span>
                          <span className="font-bold tabular-nums">{(diffOf(l) ?? 0) > 0 ? "+" : ""}{qty(diffOf(l) ?? 0)} {l.unit}{l.unitCost != null ? ` · ${money(valueOf(l))}` : ""}</span></label>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-sm m-0" style={muted}>Ticked differences change the stock level (anything booked out or delivered since it was counted still counts). Unticked ones, and the {s.toCount} not counted, stay as they are.</p>
                <div className="flex gap-3 flex-wrap">
                  <button type="button" disabled={busy} onClick={finish} style={btnSolid}>Finish and change {diffs.filter(l => chosen.has(l.id)).length} level{diffs.filter(l => chosen.has(l.id)).length === 1 ? "" : "s"}</button>
                  <button type="button" onClick={() => setReview(false)} style={btnLine}>Back to counting</button>
                </div>
              </>
            )}
          </section>
        )}
        {counting && scanOff && (
          <button type="button" onClick={backToScan} className="fixed z-20 font-bold shadow-lg print:hidden"
            style={{ ...btnSolid, right: "max(16px, env(safe-area-inset-right, 0px))", bottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)" }}>↑ Scan next</button>
        )}
        {counting && !canApprove && (
          <section style={card} className="flex flex-col gap-2" aria-label="Send for checking">
            <p className="text-sm m-0" style={muted}>
              {take.sentForCheckAt ? <>Sent for checking on {fmtDate(take.sentForCheckAt)}. </> : <>When the counting&apos;s done, send it for checking. </>}
              {initial.checkers ?? "A workshop manager"} checks the differences and finishes it.
            </p>
            <button type="button" disabled={busy || !s.counted} onClick={async () => { if (await confirmDialog(`Send stock take ${take.number} for checking? ${initial.checkers ?? "The workshop managers"} will be told it's ready.`, { confirmLabel: "Send for checking" })) await act({ action: "send_for_check" }); }}
              style={{ ...btnSolid, alignSelf: "flex-start" }}>{take.sentForCheckAt ? "Send for checking again" : "Send for checking"}</button>
          </section>
        )}
      </div>
    </>
  );
}
