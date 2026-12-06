"use client";
// Marketing › Assets & rights (6 Dec 2026). The bot only uses images marked "cleared". The
// production owns the design, so show images need the client's sign-off first: the left panel lists
// productions waiting for it, with a checked email to ask or remind.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { card, eyebrow, inp, inpStyle, muted, type Asset, type Brand } from "./marketingTypes";

type Waiting = { id: number; name: string; photos: number; request: { id: number; toName: string | null; toEmail: string; sentAt: string; lastSentAt: string; reminders: number } | null };
type Email = { kind: "ask" | "remind"; productionId: number; requestId?: number; name: string; toEmail: string; toName: string; subject: string; body: string; contacts?: { name: string; email: string | null; role: string | null }[] };

export const RIGHTS: Record<string, { label: string; color: string }> = {
  cleared: { label: "Cleared", color: "#34d399" },
  awaiting_client: { label: "Awaiting client", color: "#fbbf24" },
  not_for_use: { label: "Not for use", color: "#f87171" },
};
const ago = (iso: string) => {
  const d = Math.round((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};
const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,image/svg+xml,video/mp4,video/quicktime,video/webm";

export default function AssetsTab() {
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [productions, setProductions] = useState<{ id: number; name: string }[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [upload, setUpload] = useState<{ files: File[]; brandId: string; productionId: string; kind: string; rights: string; needsCredit: boolean; creditLine: string; tags: string } | null>(null);
  const [open, setOpen] = useState<Asset | null>(null);
  const [email, setEmail] = useState<Email | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/marketing/assets");
    if (!r.ok) return;
    const d = await r.json();
    setAssets(d.assets); setWaiting(d.waiting);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the library from the server
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    fetch("/api/marketing/brands").then(r => (r.ok ? r.json() : null)).then(x => { if (x?.brands) setBrands(x.brands.filter((b: Brand) => b.active)); }).catch(() => {});
    fetch("/api/productions").then(r => (r.ok ? r.json() : [])).then(x => { if (Array.isArray(x)) setProductions(x); }).catch(() => {});
  }, []);

  const shown = (assets ?? []).filter(a => filter === "all" ? true : filter === "logo" || filter === "video" ? a.kind === filter : String(a.brandId) === filter);

  async function doUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!upload?.files.length) return;
    setBusy(true);
    const fd = new FormData();
    upload.files.forEach(f => fd.append("files", f));
    for (const k of ["brandId", "productionId", "kind", "rights", "creditLine", "tags"] as const) if (upload[k]) fd.append(k, upload[k]);
    fd.append("needsCredit", String(upload.needsCredit));
    const r = await fetch("/api/marketing/assets", { method: "POST", body: fd });
    setBusy(false);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't upload"); return; }
    setUpload(null); load();
  }
  async function saveAsset(a: Asset, patch: Record<string, unknown>) {
    const r = await fetch(`/api/marketing/assets/${a.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't save it"); return; }
    const u = await r.json();
    setOpen(u); setAssets(xs => (xs ?? []).map(x => (x.id === u.id ? u : x)));
  }
  async function delAsset(a: Asset) {
    if (!(await confirmDialog(`Delete "${a.title}" from the library?`))) return;
    const r = await fetch(`/api/marketing/assets/${a.id}`, { method: "DELETE" });
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't delete it"); return; }
    setOpen(null); load();
  }
  async function startAsk(w: Waiting) {
    const d = await fetch(`/api/marketing/rights-requests?productionId=${w.id}`).then(r => (r.ok ? r.json() : null));
    if (d) setEmail({ kind: "ask", productionId: w.id, name: w.name, ...d });
  }
  async function startRemind(w: Waiting) {
    if (!w.request) return;
    const d = await fetch(`/api/marketing/rights-requests/${w.request.id}`).then(r => (r.ok ? r.json() : null));
    if (d) setEmail({ kind: "remind", productionId: w.id, requestId: w.request.id, name: w.name, toName: w.request.toName ?? "", ...d });
  }
  async function sendEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!email) return;
    setBusy(true);
    const r = email.kind === "ask"
      ? await fetch("/api/marketing/rights-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productionId: email.productionId, toEmail: email.toEmail, toName: email.toName, subject: email.subject, body: email.body }) })
      : await fetch(`/api/marketing/rights-requests/${email.requestId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject: email.subject, body: email.body }) });
    setBusy(false);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't send it"); return; }
    setEmail(null); load();
  }
  async function signOff(w: Waiting) {
    if (!(await confirmDialog(`Record that the client has signed off ${w.name}'s photos? They'll be marked cleared for marketing.`))) return;
    const r = await fetch("/api/marketing/signoff", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productionId: w.id, signedOff: true }) });
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't record it"); return; }
    load();
  }
  async function declined(w: Waiting) {
    if (!w.request || !(await confirmDialog(`Record that the client said no? ${w.name}'s waiting photos become "not for use".`))) return;
    await fetch(`/api/marketing/rights-requests/${w.request.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outcome: "declined" }) });
    load();
  }

  const chip = (key: string, label: string) => (
    <button key={key} onClick={() => setFilter(key)} className="px-3 py-1.5 text-sm border" style={{ borderColor: filter === key ? "var(--psg-blue)" : "var(--psg-card-border)", backgroundColor: filter === key ? "var(--psg-blue)" : "transparent", color: filter === key ? "#fff" : "var(--psg-muted)" }}>{label}</button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm max-w-2xl" style={muted}>The bot only uses images marked &ldquo;cleared&rdquo;. The production owns the design, so show images need client sign-off first.</p>
        <button onClick={() => setUpload({ files: [], brandId: brands.length === 1 ? String(brands[0].id) : "", productionId: "", kind: "", rights: "", needsCredit: false, creditLine: "", tags: "" })} className="text-sm px-4 py-2 font-medium bg-white" style={{ color: "#0b1437" }}>Upload assets</button>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4">
        <div className="p-5 space-y-3" style={{ backgroundColor: "rgba(37,99,235,0.18)" }}>
          <h3 className="font-semibold text-white">Waiting for client sign-off</h3>
          {waiting.length === 0 && <p className="text-sm" style={{ color: "#dbeafe" }}>Nothing waiting. Photos uploaded against a production wait here until its client signs them off.</p>}
          {waiting.map(w => (
            <div key={w.id} className="p-3 space-y-2" style={{ backgroundColor: "rgba(3,7,30,0.55)" }}>
              <div className="font-semibold text-white text-sm">{w.name} · {w.photos} {w.photos === 1 ? "item" : "items"}</div>
              <div className="text-xs" style={{ color: "#dbeafe" }}>
                {w.request ? `Request sent to ${w.request.toName || w.request.toEmail} ${ago(w.request.sentAt)}${w.request.reminders ? ` · ${w.request.reminders} reminder${w.request.reminders === 1 ? "" : "s"}, last ${ago(w.request.lastSentAt)}` : ""}` : "Not asked yet"}
              </div>
              <div className="flex flex-wrap gap-2">
                {w.request
                  ? <button onClick={() => startRemind(w)} className="text-xs px-3 py-1.5 border text-white" style={{ borderColor: "rgba(255,255,255,0.6)" }}>Send reminder</button>
                  : <button onClick={() => startAsk(w)} className="text-xs px-3 py-1.5 border text-white" style={{ borderColor: "rgba(255,255,255,0.6)" }}>Request sign-off</button>}
                <button onClick={() => signOff(w)} className="text-xs px-3 py-1.5" style={{ color: "#6ee7b7" }}>They said yes</button>
                {w.request && <button onClick={() => declined(w)} className="text-xs px-3 py-1.5" style={{ color: "#fca5a5" }}>They said no</button>}
              </div>
            </div>
          ))}
          <p className="text-xs" style={{ color: "#dbeafe" }}>Each production also has a &ldquo;Marketing sign-off&rdquo; tick on its own Overview.</p>
        </div>

        <div className="border p-4 space-y-4" style={card}>
          <div className="flex flex-wrap gap-2">
            {chip("all", "All")}
            {brands.map(b => chip(String(b.id), b.name))}
            {chip("logo", "Logos")}
            {chip("video", "Video")}
          </div>
          {assets === null ? <p className="text-sm" style={muted}>Loading…</p> : shown.length === 0 ? <p className="text-sm py-8 text-center" style={muted}>No assets here yet. Upload photos, logos and video for the bot to use.</p> : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {shown.map(a => (
                <button key={a.id} onClick={() => setOpen(a)} className="text-left min-w-0">
                  <div className="aspect-[4/3] w-full overflow-hidden flex items-center justify-center" style={{ backgroundColor: "rgba(37,99,235,0.35)" }}>
                    {a.fileMime.startsWith("image/") && a.fileMime !== "image/heic" && a.fileMime !== "image/heif"
                      // eslint-disable-next-line @next/next/no-img-element -- a stored file served by the Hub
                      ? <img src={`/api/marketing/assets/${a.id}/file`} alt={a.title} loading="lazy" className="w-full h-full object-cover" />
                      : <span className="text-xs text-white px-2 text-center">{a.kind === "video" ? "▶ " : ""}{a.title}</span>}
                  </div>
                  <div className="mt-1.5 text-xs font-semibold" style={{ color: RIGHTS[a.rights]?.color }}>● {RIGHTS[a.rights]?.label ?? a.rights}</div>
                  <div className="text-xs truncate" style={muted}>{[a.brand?.name ?? a.production?.name, a.needsCredit ? "Credit designer" : a.rightsNote ?? a.title].filter(Boolean).join(" · ")}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {upload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
          <form onSubmit={doUpload} className="w-full max-w-lg border p-6 space-y-4 max-h-[90vh] overflow-y-auto" style={card}>
            <h2 className="font-semibold text-white">Upload assets</h2>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Files (pictures, SVG logos or video, up to 30)</span>
              <input type="file" multiple accept={ACCEPT} className="text-sm text-white" onChange={e => setUpload({ ...upload, files: Array.from(e.target.files ?? []) })} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="block text-xs mb-1" style={muted}>Brand</span>
                <select className={inp} style={inpStyle} value={upload.brandId} onChange={e => setUpload({ ...upload, brandId: e.target.value })}>
                  <option value="">None</option>{brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select></label>
              <label className="block"><span className="block text-xs mb-1" style={muted}>Kind</span>
                <select className={inp} style={inpStyle} value={upload.kind} onChange={e => setUpload({ ...upload, kind: e.target.value })}>
                  <option value="">From the file</option><option value="photo">Photo</option><option value="logo">Logo</option><option value="video">Video</option>
                </select></label>
            </div>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Production — its photos wait for the client&apos;s sign-off</span>
              <select className={inp} style={inpStyle} value={upload.productionId} onChange={e => setUpload({ ...upload, productionId: e.target.value })}>
                <option value="">None (our own image)</option>{productions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Rights</span>
              <select className={inp} style={inpStyle} value={upload.rights} onChange={e => setUpload({ ...upload, rights: e.target.value })}>
                <option value="">{upload.productionId ? "Awaiting client (unless already signed off)" : "Cleared"}</option>
                <option value="not_for_use">Not for use</option>
              </select></label>
            <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" className="w-4 h-4" checked={upload.needsCredit} onChange={e => setUpload({ ...upload, needsCredit: e.target.checked })} />The designer must be credited</label>
            {upload.needsCredit && <label className="block"><span className="block text-xs mb-1" style={muted}>Credit line</span>
              <input className={inp} style={inpStyle} value={upload.creditLine} onChange={e => setUpload({ ...upload, creditLine: e.target.value })} placeholder="e.g. Set design: Jane Smith" /></label>}
            <label className="block"><span className="block text-xs mb-1" style={muted}>Tags</span>
              <input className={inp} style={inpStyle} value={upload.tags} onChange={e => setUpload({ ...upload, tags: e.target.value })} placeholder="set build, workshop, get-in" /></label>
            <div className="flex gap-2">
              <button type="submit" disabled={busy || !upload.files.length} className="flex-1 py-2 text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Uploading…" : `Upload ${upload.files.length || ""}`.trim()}</button>
              <button type="button" onClick={() => setUpload(null)} className="px-4 py-2 text-sm border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {open && (
        <div className="fixed inset-y-0 right-0 w-full max-w-md z-50 flex flex-col border-l shadow-2xl" style={card}>
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
            <div className="min-w-0"><div className={eyebrow} style={muted}>{open.kind}</div><h2 className="text-sm font-semibold text-white break-words">{open.title}</h2></div>
            <button onClick={() => setOpen(null)} aria-label="Close" className="text-lg hover:text-white" style={muted}>✕</button>
          </div>
          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
            {open.fileMime.startsWith("video/")
              ? <video src={`/api/marketing/assets/${open.id}/file`} controls className="w-full" />
              : open.fileMime.startsWith("image/") && !open.fileMime.includes("hei")
                // eslint-disable-next-line @next/next/no-img-element -- a stored file served by the Hub
                ? <img src={`/api/marketing/assets/${open.id}/file`} alt={open.title} className="w-full" />
                : <p style={muted}>{open.fileName}</p>}
            <label className="block"><span className="block text-xs mb-1" style={muted}>Rights</span>
              <select className={inp} style={inpStyle} value={open.rights} onChange={e => saveAsset(open, { rights: e.target.value })}>
                {Object.entries(RIGHTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select></label>
            {open.production && <p className="text-xs" style={muted}>From {open.production.name}: {open.production.marketingSignedOffAt ? "signed off by the client" : "not signed off yet, so it can't be cleared"}.</p>}
            {open.rightsNote && <p className="text-xs" style={muted}>{open.rightsNote}</p>}
            <label className="flex items-center gap-2 text-white"><input type="checkbox" className="w-4 h-4" checked={open.needsCredit} onChange={e => saveAsset(open, { needsCredit: e.target.checked })} />Credit the designer on every post</label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Credit line</span>
              <input className={inp} style={inpStyle} defaultValue={open.creditLine ?? ""} onBlur={e => e.target.value !== (open.creditLine ?? "") && saveAsset(open, { creditLine: e.target.value })} /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Brand</span>
              <select className={inp} style={inpStyle} value={open.brandId ?? ""} onChange={e => saveAsset(open, { brandId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">None</option>{brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Tags</span>
              <input className={inp} style={inpStyle} defaultValue={open.tags ?? ""} onBlur={e => e.target.value !== (open.tags ?? "") && saveAsset(open, { tags: e.target.value })} /></label>
            <p className="text-xs" style={muted}>Uploaded {new Date(open.createdAt).toLocaleDateString("en-GB")}{open.uploadedBy ? ` by ${open.uploadedBy.name}` : ""} · {(open.fileSize / 1048576).toFixed(1)} MB</p>
          </div>
          <div className="px-5 py-4 border-t flex gap-2" style={{ borderColor: "var(--psg-card-border)" }}>
            <a href={`/api/marketing/assets/${open.id}/file`} target="_blank" rel="noopener noreferrer" className="flex-1 py-2 text-sm text-center border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Open full size</a>
            <button onClick={() => delAsset(open)} className="px-3 py-2 text-sm border text-red-400" style={{ borderColor: "rgba(248,113,113,0.3)" }}>Delete</button>
          </div>
        </div>
      )}

      {email && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
          <form onSubmit={sendEmail} className="w-full max-w-lg border p-6 space-y-4 max-h-[90vh] overflow-y-auto" style={card}>
            <h2 className="font-semibold text-white">{email.kind === "ask" ? "Ask the client" : "Remind the client"}: {email.name}</h2>
            <label className="block"><span className="block text-xs mb-1" style={muted}>To</span>
              <input type="email" required readOnly={email.kind === "remind"} className={inp} style={inpStyle} value={email.toEmail} onChange={e => setEmail({ ...email, toEmail: e.target.value })} list="rights-contacts" placeholder="producer@…" />
              {email.contacts && <datalist id="rights-contacts">{email.contacts.map(c => <option key={c.email ?? c.name} value={c.email ?? ""}>{c.name}{c.role ? ` (${c.role})` : ""}</option>)}</datalist>}</label>
            {email.kind === "ask" && <label className="block"><span className="block text-xs mb-1" style={muted}>Their name</span>
              <input className={inp} style={inpStyle} value={email.toName} onChange={e => setEmail({ ...email, toName: e.target.value })} /></label>}
            <label className="block"><span className="block text-xs mb-1" style={muted}>Subject</span>
              <input required className={inp} style={inpStyle} value={email.subject} onChange={e => setEmail({ ...email, subject: e.target.value })} /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Message — check it before sending</span>
              <textarea required rows={10} className={inp} style={inpStyle} value={email.body} onChange={e => setEmail({ ...email, body: e.target.value })} /></label>
            <p className="text-xs" style={muted}>Replies come back to you.</p>
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="flex-1 py-2 text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Sending…" : "Send"}</button>
              <button type="button" onClick={() => setEmail(null)} className="px-4 py-2 text-sm border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
