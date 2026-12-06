"use client";
// Marketing › Competitors, PR & bids: press releases and the media list (stage 3d-2, 6 Dec 2026).
// Write a release (or have the bot draft it from facts typed in), choose who gets it, send yourself
// a test, and the brand's approver presses Approve: the Hub emails each journalist on their own from
// Microsoft 365, with an unsubscribe line. Opens aren't tracked.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { releaseStatus } from "@/lib/marketingPressCore";
import { card, inp, inpStyle, muted } from "./marketingTypes";

type BrandRow = { id: number; name: string; color: string | null; approves: boolean };
type Release = { id: number; brandId: number; headline: string; body: string; embargoUntil: string | null; contactLine: string | null; mediaIds: number[]; status: string; approvedAt: string | null; sentAt: string | null; recipients: number; sentCount: number; failedCount: number; createdAt: string; wouldGo: number; brand: { name: string }; approvedBy: { name: string } | null };
type Media = { id: number; name: string; email: string; outlet: string | null; beat: string | null; phone: string | null; brandIds: number[]; why: string; unsubscribedAt: string | null };
type Detail = Release & { html: string; text: string; to: { id: number; name: string; outlet: string | null }[]; sends: { name: string; outlet: string | null; sentAt: string | null; error: string | null }[] };
type RForm = { id?: number; brandId: string; headline: string; body: string; embargoUntil: string; contactLine: string; mediaIds: number[]; facts: string };
type MForm = { id?: number; name: string; email: string; outlet: string; beat: string; phone: string; brandIds: number[]; why: string };

const send = (url: string, method: string, body?: unknown) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const when = (s: string | null) => (s ? new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
// <input type="datetime-local"> works in the browser's own time: turn it to and from ISO
const toLocal = (s: string | null) => { if (!s) return ""; const d = new Date(s); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const btn = "px-3 py-1.5 text-white font-medium disabled:opacity-50";
const blue = { backgroundColor: "var(--psg-blue)" };

export default function PressPanel() {
  const [releases, setReleases] = useState<Release[] | null>(null);
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [aiReady, setAiReady] = useState(false);
  const [media, setMedia] = useState<Media[]>([]);
  const [rForm, setRForm] = useState<RForm | null>(null);
  const [mForm, setMForm] = useState<MForm | null>(null);
  const [open, setOpen] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([fetch("/api/marketing/press"), fetch("/api/marketing/media")]);
    if (a.ok) { const x = await a.json(); setReleases(x.releases); setBrands(x.brands); setAiReady(x.aiReady); }
    if (b.ok) setMedia(await b.json());
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server on open
  useEffect(() => { load(); }, [load]);

  async function call(p: Promise<Response>, fail: string): Promise<Record<string, unknown> | null> {
    setBusy(true);
    const r = await p;
    setBusy(false);
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(x.error ?? fail); return null; }
    await load();
    return x;
  }
  async function view(id: number) {
    const r = await fetch(`/api/marketing/press/${id}`);
    if (r.ok) setOpen(await r.json());
  }

  async function saveRelease(e: React.FormEvent) {
    e.preventDefault();
    if (!rForm) return;
    const body = { brandId: Number(rForm.brandId), headline: rForm.headline, body: rForm.body, embargoUntil: rForm.embargoUntil ? new Date(rForm.embargoUntil).toISOString() : null, contactLine: rForm.contactLine, mediaIds: rForm.mediaIds };
    const x = await call(send(rForm.id ? `/api/marketing/press/${rForm.id}` : "/api/marketing/press", rForm.id ? "PUT" : "POST", body), "Couldn't save it");
    if (x) { setRForm(null); await view(x.id as number); }
  }
  async function draftWithBot() {
    if (!rForm) return;
    setBusy(true);
    const r = await send("/api/marketing/press/draft", "POST", { brandId: Number(rForm.brandId), facts: rForm.facts });
    setBusy(false);
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(x.error ?? "The bot couldn't draft it"); return; }
    setRForm(f => (f ? { ...f, headline: x.headline, body: x.body } : f));
  }
  async function act(d: Detail, action: "approve" | "cancel" | "test") {
    if (action === "approve" && !(await confirmDialog(`Send "${d.headline}" to ${d.to.length} journalist${d.to.length === 1 ? "" : "s"}, each on their own? It goes within five minutes.`))) return;
    if (action === "cancel" && !(await confirmDialog("Stop sending? Anyone not sent yet won't get it."))) return;
    const x = await call(send(`/api/marketing/press/${d.id}`, "PATCH", { action }), "Couldn't do that");
    if (!x) return;
    if (action === "test") await alertDialog(`Test sent to ${x.to}.`);
    await view(d.id);
  }
  async function removeRelease(d: Detail) {
    if (!(await confirmDialog("Delete this draft?"))) return;
    if (await call(send(`/api/marketing/press/${d.id}`, "DELETE"), "Couldn't delete it")) setOpen(null);
  }
  async function copyText(d: Detail) {
    try { await navigator.clipboard.writeText(d.text); await alertDialog("Copied as plain text."); }
    catch { await alertDialog("Your browser wouldn't copy it: select the text in the preview instead."); }
  }

  async function saveMedia(e: React.FormEvent) {
    e.preventDefault();
    if (!mForm) return;
    const { id, ...body } = mForm;
    if (await call(send(id ? `/api/marketing/media/${id}` : "/api/marketing/media", id ? "PUT" : "POST", body), "Couldn't save them")) setMForm(null);
  }
  async function removeMedia(m: Media) {
    if (!(await confirmDialog(`Take ${m.name} off the media list?`))) return;
    await call(send(`/api/marketing/media/${m.id}`, "DELETE"), "Couldn't remove them");
  }

  if (!releases) return <p className="text-sm" style={muted}>Loading…</p>;
  const setR = (k: keyof RForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setRForm(f => (f ? { ...f, [k]: e.target.value } : f));
  const setM = (k: keyof MForm) => (e: React.ChangeEvent<HTMLInputElement>) => setMForm(f => (f ? { ...f, [k]: e.target.value } : f));
  const forBrand = rForm?.brandId ? media.filter(m => !m.unsubscribedAt && m.brandIds.includes(Number(rForm.brandId))) : [];
  const brandName = (id: number) => brands.find(b => b.id === id)?.name;

  return (
    <section className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Press releases</h2>
          <p style={muted}>The brand&apos;s approver presses Approve and the Hub emails each journalist on their own, from our Microsoft 365, with an unsubscribe line. Opens aren&apos;t tracked.</p>
        </div>
        <button onClick={() => { setRForm(rForm ? null : { brandId: brands.length === 1 ? String(brands[0].id) : "", headline: "", body: "", embargoUntil: "", contactLine: "", mediaIds: [], facts: "" }); setOpen(null); }} className={btn} style={blue}>{rForm ? "Close" : "+ New release"}</button>
      </div>

      {rForm && (
        <form onSubmit={saveRelease} className="border p-4 space-y-3" style={card}>
          <label className="block"><span className="block text-xs mb-1" style={muted}>Brand</span>
            <select className={inp} style={inpStyle} value={rForm.brandId} onChange={e => setRForm(f => (f ? { ...f, brandId: e.target.value, mediaIds: [] } : f))} required disabled={!!rForm.id}>
              <option value="">Choose…</option>
              {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          {!rForm.id && aiReady && (
            <details className="border p-3" style={card}>
              <summary className="cursor-pointer text-blue-400">Draft it with the bot</summary>
              <p className="text-xs mt-2" style={muted}>Type the facts: who, what, where, when, and any quotes word for word with who said them. The bot uses only these and never writes quotes. A few pence.</p>
              <textarea rows={5} className={`${inp} mt-2`} style={inpStyle} value={rForm.facts} onChange={setR("facts")} />
              <button type="button" disabled={busy || !rForm.brandId} onClick={draftWithBot} className={`${btn} mt-2`} style={blue}>{busy ? "Drafting…" : "Draft it"}</button>
            </details>
          )}
          <label className="block"><span className="block text-xs mb-1" style={muted}>Headline</span><input className={inp} style={inpStyle} value={rForm.headline} onChange={setR("headline")} required /></label>
          <label className="block"><span className="block text-xs mb-1" style={muted}>The release (blank line between paragraphs; **bold**, [link](https://…) and &quot;## &quot; headings work)</span><textarea rows={14} className={inp} style={inpStyle} value={rForm.body} onChange={setR("body")} required /></label>
          <div className="grid md:grid-cols-2 gap-3">
            <label className="block"><span className="block text-xs mb-1" style={muted}>Embargoed until (empty: for immediate release)</span><input type="datetime-local" className={inp} style={inpStyle} value={rForm.embargoUntil} onChange={setR("embargoUntil")} /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Press contact (name, email, phone)</span><input className={inp} style={inpStyle} value={rForm.contactLine} onChange={setR("contactLine")} /></label>
          </div>
          {rForm.brandId && (
            <div>
              <div className="text-xs mb-1" style={muted}>Who gets it: tick some, or leave all empty for everyone on {brandName(Number(rForm.brandId))}&apos;s media list ({forBrand.length})</div>
              {forBrand.length ? (
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {forBrand.map(m => (
                    <label key={m.id} className="flex items-center gap-1.5 text-white">
                      <input type="checkbox" checked={rForm.mediaIds.includes(m.id)} onChange={e => setRForm(f => (f ? { ...f, mediaIds: e.target.checked ? [...f.mediaIds, m.id] : f.mediaIds.filter(x => x !== m.id) } : f))} />
                      {m.name}{m.outlet ? <span style={muted}>· {m.outlet}</span> : null}
                    </label>
                  ))}
                </div>
              ) : <p className="text-xs text-amber-400">Nobody is on this brand&apos;s media list yet: add them below.</p>}
            </div>
          )}
          <button disabled={busy} className={btn} style={blue}>Save draft</button>
        </form>
      )}

      {open && (
        <div className="border p-4 space-y-3" style={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-white font-semibold">{open.headline}</span>
            <div className="flex flex-wrap gap-3 text-xs">
              {open.status === "draft" && <button onClick={() => setRForm({ id: open.id, brandId: String(open.brandId), headline: open.headline, body: open.body, embargoUntil: toLocal(open.embargoUntil), contactLine: open.contactLine ?? "", mediaIds: open.mediaIds, facts: "" })} className="text-blue-400">Edit</button>}
              <button disabled={busy} onClick={() => act(open, "test")} className="text-blue-400 disabled:opacity-50">Send me a test</button>
              <button onClick={() => copyText(open)} className="text-blue-400">Copy as text</button>
              {open.status === "draft" && brands.find(b => b.id === open.brandId)?.approves && <button disabled={busy || !open.to.length} onClick={() => act(open, "approve")} className="text-green-400 disabled:opacity-50">Approve and send to {open.to.length}</button>}
              {open.status === "sending" && brands.find(b => b.id === open.brandId)?.approves && <button disabled={busy} onClick={() => act(open, "cancel")} className="text-red-400 disabled:opacity-50">Stop sending</button>}
              {open.status === "draft" && <button disabled={busy} onClick={() => removeRelease(open)} className="text-red-400 disabled:opacity-50">Delete</button>}
              <button onClick={() => setOpen(null)} className="text-blue-400">Close</button>
            </div>
          </div>
          {open.status === "draft" && !brands.find(b => b.id === open.brandId)?.approves && <p className="text-xs" style={muted}>{open.brand.name}&apos;s approver approves it.</p>}
          {open.status === "draft" ? (
            <p className="text-xs" style={muted}>Goes to: {open.to.length ? open.to.map(t => `${t.name}${t.outlet ? ` (${t.outlet})` : ""}`).join(", ") : "nobody yet"}</p>
          ) : (
            <details className="text-xs" style={muted}>
              <summary className="cursor-pointer">{open.sentCount} of {open.recipients} sent{open.failedCount ? `, ${open.failedCount} not sent` : ""}</summary>
              <ul className="mt-1 space-y-0.5">{open.sends.map((s, i) => <li key={i}>{s.name}{s.outlet ? ` (${s.outlet})` : ""}: {s.sentAt ? `sent ${when(s.sentAt)}` : s.error ?? "waiting"}</li>)}</ul>
            </details>
          )}
          <iframe title="Release preview" sandbox="" srcDoc={`<!doctype html><html><body style="margin:0;background:#fff">${open.html}</body></html>`} className="w-full bg-white" style={{ height: 520, border: 0 }} />
        </div>
      )}

      {releases.length ? (
        <div className="border overflow-x-auto" style={card}>
          <table className="w-full text-left">
            <thead><tr className="text-xs" style={muted}><th className="p-2">Release</th><th className="p-2">Brand</th><th className="p-2">Status</th><th className="p-2">Journalists</th><th className="p-2">When</th></tr></thead>
            <tbody>
              {releases.map(r => {
                const st = releaseStatus(r.status);
                return (
                  <tr key={r.id} className="border-t cursor-pointer hover:bg-white/5" style={{ borderColor: "var(--psg-border)" }} onClick={() => view(r.id)}>
                    <td className="p-2 text-white">{r.headline}{r.embargoUntil ? <span className="ml-2 text-xs text-red-400">embargo {when(r.embargoUntil)}</span> : null}</td>
                    <td className="p-2 text-white">{r.brand.name}</td>
                    <td className="p-2"><span style={{ color: st.color }}>{st.label}</span></td>
                    <td className="p-2 text-white">{r.status === "draft" ? r.wouldGo : `${r.sentCount} of ${r.recipients}`}</td>
                    <td className="p-2" style={muted}>{when(r.sentAt ?? r.approvedAt ?? r.createdAt)}{r.approvedBy ? ` · ${r.approvedBy.name}` : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p style={muted}>No releases yet.</p>}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
        <div>
          <h3 className="text-base font-semibold text-white">Media list</h3>
          <p style={muted}>Journalists who&apos;d want our news, each with a note of why. Anyone who unsubscribes is never sent another release.</p>
        </div>
        <button onClick={() => setMForm(mForm ? null : { name: "", email: "", outlet: "", beat: "", phone: "", brandIds: brands.length === 1 ? [brands[0].id] : [], why: "" })} className={btn} style={blue}>{mForm ? "Close" : "+ Add a journalist"}</button>
      </div>

      {mForm && (
        <form onSubmit={saveMedia} className="border p-4 space-y-3" style={card}>
          <div className="grid md:grid-cols-3 gap-3">
            <label className="block"><span className="block text-xs mb-1" style={muted}>Name</span><input className={inp} style={inpStyle} value={mForm.name} onChange={setM("name")} required /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Email</span><input type="email" className={inp} style={inpStyle} value={mForm.email} onChange={setM("email")} required /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Phone</span><input className={inp} style={inpStyle} value={mForm.phone} onChange={setM("phone")} /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Outlet (e.g. The Stage)</span><input className={inp} style={inpStyle} value={mForm.outlet} onChange={setM("outlet")} /></label>
            <label className="block md:col-span-2"><span className="block text-xs mb-1" style={muted}>What they cover</span><input className={inp} style={inpStyle} value={mForm.beat} onChange={setM("beat")} /></label>
          </div>
          <label className="block"><span className="block text-xs mb-1" style={muted}>Why they&apos;d want our releases</span><input className={inp} style={inpStyle} value={mForm.why} onChange={setM("why")} required placeholder="Covers technical theatre and touring for The Stage" /></label>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <span className="text-xs" style={muted}>Gets releases from:</span>
            {brands.map(b => (
              <label key={b.id} className="flex items-center gap-1.5 text-white">
                <input type="checkbox" checked={mForm.brandIds.includes(b.id)} onChange={e => setMForm(f => (f ? { ...f, brandIds: e.target.checked ? [...f.brandIds, b.id] : f.brandIds.filter(x => x !== b.id) } : f))} />{b.name}
              </label>
            ))}
          </div>
          <button disabled={busy} className={btn} style={blue}>Save</button>
        </form>
      )}

      {media.length > 0 && (
        <div className="border overflow-x-auto" style={card}>
          <table className="w-full text-left">
            <thead><tr className="text-xs" style={muted}><th className="p-2">Name</th><th className="p-2">Outlet</th><th className="p-2">Brands</th><th className="p-2">Why</th><th className="p-2"></th></tr></thead>
            <tbody>
              {media.map(m => (
                <tr key={m.id} className="border-t" style={{ borderColor: "var(--psg-border)", opacity: m.unsubscribedAt ? 0.6 : 1 }}>
                  <td className="p-2 text-white">{m.name}<div className="text-xs" style={muted}>{m.email}{m.phone ? ` · ${m.phone}` : ""}</div></td>
                  <td className="p-2 text-white">{m.outlet ?? "—"}{m.beat ? <div className="text-xs" style={muted}>{m.beat}</div> : null}</td>
                  <td className="p-2 text-white">{m.brandIds.map(brandName).filter(Boolean).join(", ") || "—"}</td>
                  <td className="p-2" style={muted}>{m.unsubscribedAt ? <span className="text-amber-400">Unsubscribed {when(m.unsubscribedAt)}</span> : m.why}</td>
                  <td className="p-2 text-xs whitespace-nowrap">
                    <button onClick={() => setMForm({ id: m.id, name: m.name, email: m.email, outlet: m.outlet ?? "", beat: m.beat ?? "", phone: m.phone ?? "", brandIds: m.brandIds, why: m.why })} className="text-blue-400 mr-3">Edit</button>
                    <button disabled={busy} onClick={() => removeMedia(m)} className="text-red-400 disabled:opacity-50">Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
