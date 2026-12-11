"use client";

// Weekly offers (rentals website stage 4, 11 Dec 2026): every Thursday the Hub drafts an offer for the
// next 4 weeks from Friday, filled with kit that's quiet then. The office adds or removes kit, sets
// the % off (per item, or one for all), changes the dates if need be, and approves it. Approved
// offers show on the website for hires within their dates, and are over by themselves after.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SpaceTheme } from "@/lib/spaces";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { RentalsHeader, api } from "@/components/rentals/shared";
import { gbp } from "@/components/rentals/format";
import { card, h2, muted, btnSolid, btnLine, input, label as lbl } from "@/lib/twsUi";
import { OFFER_DAYS, offerPrice } from "@/lib/rentalOffersCore";

type Kit = { id: number; name: string; category: string | null; onWebsite: boolean; dayRate: number | null; weekRate: number | null };
type Item = { productId: number; pct: number | null; quietDays: number | null; product: { name: string; category: string | null; dayRate: number | null; weekRate: number | null; onWebsite: boolean; archived: boolean } };
type Offer = { id: number; updatedAt: string; startsOn: string; endsOn: string; allPct: number | null; status: string; approvedAt: string | null; autoFilled: boolean; items: Item[] };
type Settings = { quietPct: number; veryQuietPct: number; autoFill: boolean };
type Data = { current: Offer[]; past: Offer[]; settings: Settings; today: string };
type Form = { startsOn: string; endsOn: string; allPct: string; items: { productId: number; pct: string; quietDays: number | null }[] };

const ymd = (s: string) => s.slice(0, 10);
const nice = (s: string) => new Date(`${ymd(s)}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const toForm = (o: Offer): Form => ({ startsOn: ymd(o.startsOn), endsOn: ymd(o.endsOn), allPct: o.allPct == null ? "" : String(o.allPct), items: o.items.map(i => ({ productId: i.productId, pct: i.pct == null ? "" : String(i.pct), quietDays: i.quietDays })) });
const state = (o: Offer, today: string) => (o.status !== "approved" ? "Draft" : ymd(o.startsOn) > today ? "Approved: starts soon" : "On the website now");

export default function Offers({ space, products, want }: { space: SpaceTheme; products: Kit[]; want: number | null }) {
  const S = `/api/spaces/${space.slug}/rentals/offers`;
  const [data, setData] = useState<Data | null>(null);
  const [openId, setOpenId] = useState<number | null>(want);
  const [edit, setEdit] = useState<{ key: string; f: Form } | null>(null); // the form as typed, for the offer as loaded
  const [busy, setBusy] = useState(false);
  const [find, setFind] = useState("");
  const [settings, setSettings] = useState<{ quietPct: string; veryQuietPct: string; autoFill: boolean } | null>(null);

  const loaded = useCallback((d: Data | null) => {
    if (d) { setData(d); setSettings({ quietPct: String(d.settings.quietPct), veryQuietPct: String(d.settings.veryQuietPct), autoFill: d.settings.autoFill }); }
    return d;
  }, []);
  const reload = useCallback(async () => loaded(await api<Data>(S)), [S, loaded]);
  useEffect(() => { api<Data>(S).then(loaded); }, [S, loaded]);

  const offer = data ? [...data.current, ...data.past].find(o => o.id === openId) ?? null : null;
  // The form follows the offer as saved, until something is typed (then it's kept until the next save)
  const offerKey = offer ? `${offer.id}:${offer.updatedAt}` : "";
  const form = offer ? (edit && edit.key === offerKey ? edit.f : toForm(offer)) : null;
  const setForm = (f: Form) => setEdit({ key: offerKey, f });
  const isPast = !!(offer && data && ymd(offer.endsOn) < data.today);
  const kitById = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const dirty = !!(offer && form && JSON.stringify(toForm(offer)) !== JSON.stringify(form));

  async function act(url: string, method: string, body?: unknown) {
    setBusy(true);
    const r = await api<{ offer?: Offer; added?: number }>(url, method, body);
    setBusy(false);
    if (r) { setEdit(null); await reload(); }
    return r;
  }
  const body = (f: Form) => ({ startsOn: f.startsOn, endsOn: f.endsOn, allPct: f.allPct === "" ? null : f.allPct, items: f.items.map(i => ({ productId: i.productId, pct: i.pct === "" ? null : i.pct })) });
  async function save(extra: Record<string, unknown> = {}) {
    if (!offer || !form) return false;
    return !!(await act(`/api/rentals/offers/${offer.id}`, "PATCH", { ...body(form), ...extra }));
  }
  async function newOffer() {
    const r = await act(S, "POST", {});
    if (r?.offer) { setOpenId(r.offer.id); await alertDialog(r.added ? `A new draft offer for the next 4 weeks, with ${r.added} quiet item${r.added === 1 ? "" : "s"} at the suggested % off. Check it, then approve it.` : "A new draft offer for the next 4 weeks. No ticked kit is quiet enough to suggest: add kit yourself."); }
  }
  async function fill() {
    if (!offer) return;
    if (dirty && !(await save())) return;
    const r = await act(`/api/rentals/offers/${offer.id}/fill`, "POST");
    if (r) await alertDialog(r.added ? `Added ${r.added} quiet item${r.added === 1 ? "" : "s"}.` : "No more quiet kit for these dates.");
  }
  async function remove() {
    if (!offer || !(await confirmDialog(`Delete this offer (${nice(offer.startsOn)} to ${nice(offer.endsOn)})?${offer.status === "approved" ? " It comes off the website straight away." : ""}`, { confirmLabel: "Delete" }))) return;
    if (await act(`/api/rentals/offers/${offer.id}`, "DELETE")) setOpenId(null);
  }
  const add = (id: number) => form && !form.items.some(i => i.productId === id) && setForm({ ...form, items: [...form.items, { productId: id, pct: "", quietDays: null }] });
  const found = find.trim().length > 1 && form ? products.filter(p => p.name.toLowerCase().includes(find.trim().toLowerCase()) && !form.items.some(i => i.productId === p.id)).slice(0, 12) : [];

  return (
    <>
      <RentalsHeader space={space} title="Weekly offers" line="Quiet kit at a % off for hires within the offer's dates, on the website and in quotes. The Hub drafts one every Thursday for the next 4 weeks; approve it and it shows from then until its last day.">
        <button type="button" disabled={busy} style={btnSolid} onClick={newOffer}>+ New offer</button>
      </RentalsHeader>
      <div className="px-4 sm:px-10 pt-6 pb-10 grid gap-6 xl:grid-cols-5 items-start">
        <section style={card} className="xl:col-span-2 flex flex-col gap-3 min-w-0" aria-label="Offers">
          <h2 style={h2}>Offers</h2>
          {!data ? <p className="text-sm" style={muted}>Loading…</p> : !data.current.length ? <p className="text-sm" style={muted}>No offers coming up. The next is drafted on Thursday, or make one now.</p> : null}
          <ul className="flex flex-col">
            {data?.current.map(o => (
              <li key={o.id}><button type="button" onClick={() => setOpenId(o.id)} className="w-full text-left py-3 flex flex-col gap-1" style={{ borderBottom: "1px solid var(--tws-line)", background: openId === o.id ? "var(--tws-accent-light)" : undefined }}>
                <span className="flex justify-between gap-2"><span className="font-semibold">{nice(o.startsOn)} – {nice(o.endsOn)}</span>
                  <span className="text-[11px] font-bold px-2 py-0.5" style={o.status === "approved" ? { background: "var(--tws-good-bg, #dcfce7)", color: "var(--tws-good-ink, #166534)" } : { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }}>{state(o, data.today)}</span></span>
                <span className="text-xs" style={muted}>{o.items.length} item{o.items.length === 1 ? "" : "s"}{o.allPct != null ? ` · ${o.allPct}% off for all` : ""}{o.autoFilled ? " · drafted on Thursday" : ""}</span>
              </button></li>
            ))}
          </ul>
          {!!data?.past.length && <details><summary className="text-sm font-semibold cursor-pointer">Past offers</summary>
            <ul className="flex flex-col mt-2">{data.past.map(o => <li key={o.id}><button type="button" onClick={() => setOpenId(o.id)} className="text-sm py-1.5 text-left" style={{ color: "var(--tws-accent-ink)" }}>{nice(o.startsOn)} – {nice(o.endsOn)} · {o.items.length} items{o.status !== "approved" ? " (never approved)" : ""}</button></li>)}</ul>
          </details>}

          {settings && (
            <details className="mt-2" style={{ borderTop: "1px solid var(--tws-line)", paddingTop: 12 }}>
              <summary className="text-sm font-semibold cursor-pointer">Suggested discounts (a setting)</summary>
              <p className="text-xs mt-2" style={muted}>Each Thursday the Hub looks at ticked kit over the next 4 weeks. A day is quiet when no more than a quarter of the item&apos;s units are booked or on quotes.</p>
              <div className="grid grid-cols-2 gap-3 mt-2">
                <div><label style={lbl} htmlFor="o-q">Quiet (3 days in 4 or more), % off</label><input id="o-q" style={input} inputMode="numeric" value={settings.quietPct} onChange={e => setSettings({ ...settings, quietPct: e.target.value })} /></div>
                <div><label style={lbl} htmlFor="o-vq">Nothing booked all 4 weeks, % off</label><input id="o-vq" style={input} inputMode="numeric" value={settings.veryQuietPct} onChange={e => setSettings({ ...settings, veryQuietPct: e.target.value })} /></div>
              </div>
              <label className="flex gap-2 items-center text-sm mt-2"><input type="checkbox" checked={settings.autoFill} onChange={e => setSettings({ ...settings, autoFill: e.target.checked })} /> Draft an offer every Thursday</label>
              <button type="button" disabled={busy} style={{ ...btnLine, marginTop: 8 }} onClick={async () => { setBusy(true); const r = await api(`${S}/settings`, "PUT", { ...settings }); setBusy(false); if (r) await alertDialog("Saved. The next Thursday draft uses these."); }}>Save settings</button>
            </details>
          )}
        </section>

        {offer && form && data ? (
          <form onSubmit={e => { e.preventDefault(); save(); }} style={{ ...card, borderTop: "6px solid var(--tws-accent)" }} className="xl:col-span-3 flex flex-col gap-4 min-w-0" aria-label="Offer">
            <div className="flex justify-between gap-3 flex-wrap items-start">
              <h2 style={h2}>Offer: {nice(form.startsOn)} – {nice(form.endsOn)}</h2>
              <span className="text-[11px] font-bold px-2 py-1" style={offer.status === "approved" ? { background: "var(--tws-good-bg, #dcfce7)", color: "var(--tws-good-ink, #166534)" } : { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }}>{isPast ? "Over" : state(offer, data.today)}</span>
            </div>
            <p className="text-sm" style={muted}>Offer prices count for hires that go out on or after the first day and come back by the last. {offer.status === "approved" ? "It's approved: changes show on the website when you save." : "It's a draft: nothing shows on the website until you approve it."}</p>
            <div className="grid sm:grid-cols-3 gap-3">
              <div><label style={lbl} htmlFor="o-from">First day</label><input id="o-from" type="date" style={input} disabled={isPast} value={form.startsOn} onChange={e => setForm({ ...form, startsOn: e.target.value })} /></div>
              <div><label style={lbl} htmlFor="o-to">Last day</label><input id="o-to" type="date" style={input} disabled={isPast} value={form.endsOn} onChange={e => setForm({ ...form, endsOn: e.target.value })} /></div>
              <div><label style={lbl} htmlFor="o-all">% off for all (items without their own)</label><input id="o-all" style={input} inputMode="numeric" placeholder="e.g. 25" disabled={isPast} value={form.allPct} onChange={e => setForm({ ...form, allPct: e.target.value })} /></div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex justify-between items-baseline gap-2 flex-wrap"><h3 className="font-bold text-sm">Kit on offer ({form.items.length})</h3>
                {!isPast && <button type="button" disabled={busy} className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={fill}>Add the quiet kit for these dates</button>}</div>
              {!form.items.length && <p className="text-sm" style={muted}>No kit yet. Add the quiet kit, or search for any kit below.</p>}
              {!!form.items.length && (
                <div className="overflow-x-auto"><table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
                  <thead><tr style={muted}><th className="text-left py-1 pr-2">Kit</th><th className="text-left py-1 pr-2">Quiet</th><th className="text-right py-1 pr-2">Day rate</th><th className="text-left py-1 pr-2">% off</th><th className="text-right py-1 pr-2">Offer day rate</th><th /></tr></thead>
                  <tbody>{form.items.map((it, i) => {
                    const k = kitById.get(it.productId), p = offer.items.find(x => x.productId === it.productId)?.product;
                    const name = k?.name ?? p?.name ?? "Kit", day = k?.dayRate ?? p?.dayRate ?? null, onWeb = k ? k.onWebsite : !!p?.onWebsite;
                    const pct = it.pct === "" ? (form.allPct === "" ? null : Number(form.allPct)) : Number(it.pct);
                    return (
                      <tr key={it.productId} style={{ borderTop: "1px solid var(--tws-line)" }}>
                        <td className="py-1.5 pr-2">{name}{!onWeb && <span className="block text-xs" style={{ color: "var(--tws-warn-ink)" }}>Not on the website: tick it in Kit to show it</span>}</td>
                        <td className="py-1.5 pr-2 text-xs" style={muted}>{it.quietDays != null ? `${it.quietDays} of ${OFFER_DAYS} days` : "added by hand"}</td>
                        <td className="py-1.5 pr-2 text-right">{day != null ? gbp(day) : "—"}</td>
                        <td className="py-1.5 pr-2"><input aria-label={`% off ${name}`} style={{ ...input, width: 72, padding: "4px 6px" }} inputMode="numeric" disabled={isPast} placeholder={form.allPct || "%"} value={it.pct} onChange={e => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, pct: e.target.value } : x)) })} /></td>
                        <td className="py-1.5 pr-2 text-right font-semibold">{day != null && pct && pct > 0 && pct <= 90 ? gbp(offerPrice(day, pct)) : "—"}</td>
                        <td className="py-1.5 text-right">{!isPast && <button type="button" aria-label={`Remove ${name}`} className="text-xs font-semibold" style={{ color: "var(--tws-bad-ink)" }} onClick={() => setForm({ ...form, items: form.items.filter((_, j) => j !== i) })}>Remove</button>}</td>
                      </tr>
                    );
                  })}</tbody>
                </table></div>
              )}
              {!isPast && (
                <div className="flex flex-col gap-1">
                  <label style={lbl} htmlFor="o-find">Add any kit</label>
                  <input id="o-find" style={input} placeholder="Search the kit" value={find} onChange={e => setFind(e.target.value)} />
                  {found.map(p => <button type="button" key={p.id} className="text-left text-sm py-1" style={{ color: "var(--tws-accent-ink)" }} onClick={() => { add(p.id); setFind(""); }}>+ {p.name}{p.category ? ` · ${p.category}` : ""}{!p.onWebsite ? " (not on the website)" : ""}</button>)}
                  {find.trim().length > 1 && !found.length && <span className="text-xs" style={muted}>Nothing found.</span>}
                </div>
              )}
            </div>

            {!isPast && (
              <div className="flex gap-2 flex-wrap items-center">
                <button type="submit" disabled={busy || !dirty} style={btnLine}>Save</button>
                {offer.status !== "approved"
                  ? <button type="button" disabled={busy} style={btnSolid} onClick={async () => { if (await save({ status: "approved" })) await alertDialog(`Approved. It shows on the website now, for hires from ${nice(form.startsOn)} to ${nice(form.endsOn)}.`); }}>Approve: show on the website</button>
                  : <button type="button" disabled={busy} style={btnLine} onClick={async () => { if (await confirmDialog("Take this offer off the website and back to draft?", { confirmLabel: "Back to draft" })) await save({ status: "draft" }); }}>Back to draft</button>}
                <button type="button" disabled={busy} className="text-sm font-semibold ml-auto" style={{ color: "var(--tws-bad-ink)" }} onClick={remove}>Delete</button>
              </div>
            )}
            {dirty && <p className="text-xs" style={{ color: "var(--tws-warn-ink)" }}>Not saved yet.</p>}
          </form>
        ) : (
          <section style={card} className="xl:col-span-3"><p className="text-sm" style={muted}>Pick an offer to check and approve it.</p></section>
        )}
      </div>
    </>
  );
}
