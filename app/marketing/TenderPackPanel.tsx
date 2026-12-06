"use client";
// Marketing › Competitors, PR & bids: the tender marketing pack (stage 3d-3, 6 Dec 2026). Choose a
// tender; the Hub ticks the case studies that match it best and the brand's newest cleared photos,
// and adds our Google review and follower figures. Change the ticks, add a line about us, and make
// the PDF to go with the bid. Only photos the client has cleared are offered.
import { useEffect, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { MAX_PACK_CASES, MAX_PACK_PHOTOS } from "@/lib/marketingAwardsCore";
import { card, inp, inpStyle, muted } from "./marketingTypes";

type Tender = { id: number; title: string; buyer: string | null; closesAt: string | null };
type Pick = { id: number; title: string; chosen: boolean; sectors?: string | null };
type Pack = { tender: { id: number; title: string; buyer: string | null }; brands: { id: number; name: string }[]; brandId: number | null; cases: Pick[]; photos: Pick[]; figures: string[] };

const btn = "px-3 py-1.5 text-white font-medium disabled:opacity-50";
const blue = { backgroundColor: "var(--psg-blue)" };

export default function TenderPackPanel() {
  const [tenders, setTenders] = useState<Tender[] | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [tenderId, setTenderId] = useState("");
  const [pack, setPack] = useState<Pack | null>(null);
  const [intro, setIntro] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/marketing/tender-pack").then(async r => {
      if (r.ok) setTenders((await r.json()).tenders);
      else setBlocked(true);
    });
  }, []);

  async function choose(id: string, brandId?: number) {
    setTenderId(id);
    setPack(null);
    if (!id) return;
    const r = await fetch(`/api/marketing/tender-pack?tenderId=${id}${brandId ? `&brandId=${brandId}` : ""}`);
    if (r.ok) setPack(await r.json());
    else await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't load that tender");
  }
  const toggle = (k: "cases" | "photos", id: number, max: number) => setPack(p => {
    if (!p) return p;
    const on = p[k].filter(x => x.chosen).length;
    return { ...p, [k]: p[k].map(x => (x.id === id ? { ...x, chosen: !x.chosen && on < max ? true : false } : x)) };
  });
  async function make() {
    if (!pack) return;
    setBusy(true);
    const r = await fetch("/api/marketing/tender-pack", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tenderId: pack.tender.id, brandId: pack.brandId, caseIds: pack.cases.filter(c => c.chosen).map(c => c.id), photoIds: pack.photos.filter(p => p.chosen).map(p => p.id), intro }) });
    setBusy(false);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't make the pack"); return; }
    const url = URL.createObjectURL(await r.blob());
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  if (blocked) return null; // not PSG staff with tenders: nothing to show
  if (!tenders) return <p className="text-sm" style={muted}>Loading…</p>;

  return (
    <section className="space-y-4 text-sm">
      <div>
        <h2 className="text-base font-semibold text-white">Tender marketing pack</h2>
        <p style={muted}>A PDF to go with a bid: our review and follower figures, the case studies that match the tender, and cleared photos.</p>
      </div>
      <select className={inp} style={inpStyle} value={tenderId} onChange={e => choose(e.target.value)}>
        <option value="">Choose a tender…</option>
        {tenders.map(t => <option key={t.id} value={t.id}>{t.title}{t.buyer ? ` · ${t.buyer}` : ""}</option>)}
      </select>
      {pack && (
        <div className="border p-4 space-y-4" style={card}>
          <label className="block"><span className="block text-xs mb-1" style={muted}>Brand</span>
            <select className={inp} style={inpStyle} value={pack.brandId ?? ""} onChange={e => choose(tenderId, Number(e.target.value))}>
              {pack.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label className="block"><span className="block text-xs mb-1" style={muted}>A line or two about us for the top (optional)</span><textarea rows={3} className={inp} style={inpStyle} value={intro} onChange={e => setIntro(e.target.value)} /></label>
          <div>
            <div className="text-xs mb-1" style={muted}>In numbers</div>
            {pack.figures.length ? <ul className="list-disc pl-5 text-white">{pack.figures.map(f => <li key={f}>{f}</li>)}</ul> : <p className="text-xs" style={muted}>No review or follower figures yet: they fill in once Google Business Profile and the social accounts are connected.</p>}
          </div>
          <div>
            <div className="text-xs mb-1" style={muted}>Case studies (up to {MAX_PACK_CASES}; the best matches are ticked)</div>
            <div className="max-h-48 overflow-y-auto space-y-1">
              {pack.cases.length ? pack.cases.map(c => (
                <label key={c.id} className="flex items-center gap-2 text-white"><input type="checkbox" checked={c.chosen} onChange={() => toggle("cases", c.id, MAX_PACK_CASES)} />{c.title}{c.sectors ? <span className="text-xs" style={muted}>{c.sectors}</span> : null}</label>
              )) : <p className="text-xs" style={muted}>No case studies yet: add them in Tenders and bids › Library.</p>}
            </div>
          </div>
          <div>
            <div className="text-xs mb-1" style={muted}>Cleared photos (up to {MAX_PACK_PHOTOS})</div>
            <div className="max-h-48 overflow-y-auto grid sm:grid-cols-2 gap-x-4 gap-y-1">
              {pack.photos.length ? pack.photos.map(p => (
                <label key={p.id} className="flex items-center gap-2 text-white"><input type="checkbox" checked={p.chosen} onChange={() => toggle("photos", p.id, MAX_PACK_PHOTOS)} />{p.title}</label>
              )) : <p className="text-xs" style={muted}>No cleared photos for this brand yet (Marketing › Assets & rights).</p>}
            </div>
          </div>
          <button disabled={busy} onClick={make} className={btn} style={blue}>{busy ? "Making it…" : "Make the PDF"}</button>
        </div>
      )}
    </section>
  );
}
