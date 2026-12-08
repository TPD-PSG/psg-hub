"use client";
// Venues › OneDrive folders (8 Dec 2026): the venue library the Hub reads (OneDrive → Hub only), each unlinked
// venue's suggested folder to confirm (matched by name), "Confirm all exact matches", read the folders again,
// and venues whose last sync failed. Admins can change the library's link.

import { useEffect, useState } from "react";

type Suggestion = { venue: { id: number; name: string; city: string | null }; folder: { itemId: string; name: string; path: string; webUrl: string | null }; score: number };
type Data = {
  configured: boolean; link: string; indexed: string | null; folders: number; linked: number; canSetLink: boolean;
  failing: { id: number; name: string; oneDriveError: string }[]; suggestions: Suggestion[];
};

const muted = { color: "var(--psg-muted)" };
const FIT = ["", "Close", "Starts the same", "Same name"];

export default function VenueOneDriveLinks({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/venues/onedrive").then(async r => {
      const j = await r.json().catch(() => null);
      if (!live) return;
      if (r.ok) setD(j); else setFailed(j?.error ?? "Couldn't load the OneDrive folders.");
    }).catch(() => { if (live) setFailed("Couldn't load the OneDrive folders."); });
    return () => { live = false; };
  }, [version]);

  async function post(key: string, body: Record<string, unknown>, method = "POST") {
    setBusy(key); setMsg(null);
    const r = await fetch("/api/venues/onedrive", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setBusy(null);
    if (!r?.ok) { setMsg(j?.error ?? "Couldn't do that. Try again."); return null; }
    setVersion(v => v + 1);
    return j;
  }
  async function confirm(list: Suggestion[], key: string) {
    const j = await post(key, { action: "confirm", pairs: list.map(s => ({ venueId: s.venue.id, itemId: s.folder.itemId })) });
    if (j) { setMsg(`${j.linked} linked${j.errors?.length ? ` · ${j.errors.join("; ")}` : ""}. Their files copy at the next sync.`); onChanged(); }
  }

  const exact = d?.suggestions.filter(s => s.score === 3) ?? [];
  const btn = "text-xs px-3 py-1.5 rounded font-medium disabled:opacity-50";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto" style={{ backgroundColor: "rgba(0,0,0,0.7)" }} role="dialog" aria-label="OneDrive folders">
      <div className="w-full max-w-3xl rounded-xl shadow-2xl my-8" style={{ backgroundColor: "var(--psg-card-bg)", border: "1px solid var(--psg-card-border)" }}>
        <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
          <div>
            <h2 className="font-semibold">OneDrive folders</h2>
            <p className="text-xs mt-0.5" style={muted}>Each venue&apos;s documents are copied in from its folder in the venue library. OneDrive stays the master: change files there and the Hub follows.</p>
          </div>
          <button onClick={onClose} className="text-xl leading-none" style={muted} aria-label="Close">×</button>
        </div>
        <div className="p-4 space-y-4">
          {failed ? <div className="text-sm" style={{ color: "#f87171" }}>{failed}</div> : !d ? <div className="text-sm" style={muted}>Loading…</div> : (
            <>
              {!d.configured && (
                <div className="text-sm rounded p-2" style={{ color: "#fbbf24", backgroundColor: "rgba(251,191,36,0.1)" }}>
                  The Hub can&apos;t read SharePoint yet: its Microsoft 365 app needs permission to read the venue library. Links you confirm now start copying once it has.
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div style={muted}>
                  {d.folders ? `${d.folders} folders read${d.indexed ? ` ${new Date(d.indexed).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}` : "Folders not read yet"} · {d.linked} venues linked
                </div>
                <div className="flex flex-wrap gap-2">
                  {d.configured && <button disabled={!!busy} onClick={async () => { const j = await post("index", { action: "index" }); if (j) setMsg(`${j.folders} folders read.`); }} className={btn} style={{ ...muted, backgroundColor: "rgba(255,255,255,0.05)" }}>{busy === "index" ? "Reading…" : "Read folders now"}</button>}
                  {exact.length > 0 && <button disabled={!!busy} onClick={() => confirm(exact, "all")} className={`${btn} text-white`} style={{ backgroundColor: "var(--psg-blue)" }}>{busy === "all" ? "Linking…" : `Confirm all same-name matches (${exact.length})`}</button>}
                </div>
              </div>
              {msg && <div className="text-xs" style={muted}>{msg}</div>}

              {d.failing.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-widest" style={{ color: "#f87171" }}>Last sync failed</div>
                  {d.failing.map(f => <div key={f.id} className="text-xs"><span className="text-white">{f.name}</span> <span style={muted}>· {f.oneDriveError}</span></div>)}
                </div>
              )}

              <div className="space-y-1">
                <div className="text-xs font-semibold uppercase tracking-widest" style={muted}>Suggested folders</div>
                {d.suggestions.length === 0 ? <p className="text-sm" style={muted}>{d.folders ? "No more matches by name. Link the rest from each venue's Documents tab." : "Read the folders to see suggestions."}</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-xs text-left" style={muted}><th className="py-1 pr-2 font-medium">Venue</th><th className="pr-2 font-medium">Folder</th><th className="pr-2 font-medium">Fit</th><th /></tr></thead>
                      <tbody>
                        {d.suggestions.map(s => (
                          <tr key={s.venue.id} className="border-t align-top" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                            <td className="py-1 pr-2">{s.venue.name}{s.venue.city ? <span className="text-xs" style={muted}> · {s.venue.city}</span> : null}</td>
                            <td className="py-1 pr-2"><span className="text-white">{s.folder.name}</span><div className="text-xs" style={muted}>{s.folder.path}</div></td>
                            <td className="py-1 pr-2 text-xs" style={muted}>{FIT[s.score]}</td>
                            <td className="py-1 text-right"><button disabled={!!busy} onClick={() => confirm([s], `v${s.venue.id}`)} className="text-xs px-2.5 py-1 rounded font-medium disabled:opacity-50" style={{ color: "var(--psg-blue)", backgroundColor: "rgba(59,130,246,0.12)" }}>{busy === `v${s.venue.id}` ? "…" : "Confirm"}</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <details>
                <summary className="text-xs cursor-pointer" style={muted}>Venue library</summary>
                <div className="mt-2 space-y-2">
                  <a href={d.link} target="_blank" rel="noreferrer" className="text-xs break-all" style={{ color: "var(--psg-blue)" }}>{d.link}</a>
                  {d.canSetLink && (
                    <div className="flex flex-wrap gap-2">
                      <input aria-label="Sharing link to the venue library" placeholder="Paste a SharePoint sharing link" value={link ?? ""} onChange={e => setLink(e.target.value)}
                        className="flex-1 min-w-48 rounded px-2 py-1.5 text-sm text-white border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }} />
                      <button disabled={!!busy || !link?.trim()} onClick={async () => { if (await post("link", { link }, "PATCH")) { setLink(null); setMsg("Library changed. Read the folders again."); } }} className={btn} style={{ ...muted, backgroundColor: "rgba(255,255,255,0.05)" }}>Change library</button>
                    </div>
                  )}
                </div>
              </details>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
