"use client";
// One venue's OneDrive folder on its Documents tab (8 Dec 2026, OneDrive → Hub only): which folder it's linked
// to and when it last synced, Sync now, Open folder, Change and Unlink; or, when not linked, the suggested
// folder and a search of the venue library. onSynced reloads the document list.

import { useEffect, useState } from "react";

type Folder = { itemId: string; name: string; path: string };
type State = {
  configured: boolean; indexed: boolean;
  linked: { path: string | null; url: string | null; syncedAt: string | null; error: string | null } | null;
  suggestion: Folder | null;
};

const muted = { color: "var(--psg-muted)" };
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function VenueOneDrive({ venueId, onSynced }: { venueId: number; onSynced: () => void }) {
  const [s, setS] = useState<State | null>(null);
  const [version, setVersion] = useState(0);
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Folder[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/venues/${venueId}/onedrive`).then(r => r.ok ? r.json() : null).then(j => { if (live) setS(j); }).catch(() => {});
    return () => { live = false; };
  }, [venueId, version]);

  useEffect(() => {
    if (!picking) return;
    let live = true;
    const t = setTimeout(() => {
      fetch(`/api/venues/${venueId}/onedrive?q=${encodeURIComponent(q)}`).then(r => r.ok ? r.json() : null).then(j => { if (live && j) setFound(j.folders); }).catch(() => {});
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [picking, q, venueId]);

  async function act(body: Record<string, unknown>) {
    setBusy(true); setMsg(null);
    const r = await fetch(`/api/venues/${venueId}/onedrive`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setBusy(false);
    const sync = j?.sync ?? (body.action === "sync" ? j : null);
    if (!r?.ok) setMsg(j?.error ?? "Couldn't do that. Try again.");
    else if (sync?.error) setMsg(sync.error);
    else if (sync) setMsg(`${sync.added} added, ${sync.updated} updated, ${sync.removed} removed${sync.skipped ? `, ${sync.skipped} too big to copy (open them in OneDrive)` : ""}`);
    setPicking(false); setVersion(v => v + 1); onSynced();
  }

  if (!s || (!s.indexed && !s.linked)) {
    // Nothing to show until the Hub has read the venue library once
    return s && !s.configured ? null : s ? <p className="text-xs" style={muted}>OneDrive: the venue library hasn&apos;t been read yet (Venues › OneDrive folders).</p> : null;
  }

  const box = { backgroundColor: "rgba(255,255,255,0.04)", border: "1px solid var(--psg-card-border)" };
  const btn = "text-xs px-2.5 py-1 rounded font-medium disabled:opacity-50";
  return (
    <div className="rounded-lg p-3 space-y-2" style={box}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-widest" style={muted}>OneDrive folder</div>
          {s.linked ? (
            <>
              <div className="text-sm text-white break-words">{s.linked.path}</div>
              <div className="text-xs" style={s.linked.error ? { color: "#f87171" } : muted}>
                {s.linked.error ? `Last sync failed: ${s.linked.error}` : s.linked.syncedAt ? `Synced ${when(s.linked.syncedAt)}` : s.configured ? "Not synced yet" : "Copies once the Hub's Microsoft 365 app can read the library"}
              </div>
            </>
          ) : s.suggestion ? (
            <div className="text-sm text-white">Looks like: <span className="break-words">{s.suggestion.path}</span></div>
          ) : <div className="text-sm" style={muted}>Not linked. Pick this venue&apos;s folder.</div>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {s.linked ? (
            <>
              {s.configured && <button disabled={busy} onClick={() => act({ action: "sync" })} className={`${btn} text-white`} style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Syncing…" : "Sync now"}</button>}
              {s.linked.url && <a href={s.linked.url} target="_blank" rel="noreferrer" className={btn} style={{ color: "var(--psg-blue)", backgroundColor: "rgba(59,130,246,0.12)" }}>Open folder</a>}
              <button disabled={busy} onClick={() => setPicking(p => !p)} className={btn} style={{ ...muted, backgroundColor: "rgba(255,255,255,0.05)" }}>Change</button>
              <button disabled={busy} onClick={() => act({ action: "unlink" })} className={btn} style={{ ...muted, backgroundColor: "rgba(255,255,255,0.05)" }} title="The copied files go from the Hub; files added here stay">Unlink</button>
            </>
          ) : (
            <>
              {s.suggestion && <button disabled={busy} onClick={() => act({ action: "link", itemId: s.suggestion!.itemId })} className={`${btn} text-white`} style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Linking…" : "Link this folder"}</button>}
              <button disabled={busy} onClick={() => setPicking(p => !p)} className={btn} style={{ ...muted, backgroundColor: "rgba(255,255,255,0.05)" }}>{s.suggestion ? "Pick another" : "Pick folder"}</button>
            </>
          )}
        </div>
      </div>
      {picking && (
        <div className="space-y-1">
          <input autoFocus aria-label="Search the venue library's folders" placeholder="Search folders, e.g. Richmond" value={q} onChange={e => setQ(e.target.value)}
            className="w-full rounded px-2 py-1.5 text-sm text-white border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }} />
          <div className="max-h-56 overflow-y-auto space-y-0.5">
            {found.map(f => (
              <button key={f.itemId} disabled={busy} onClick={() => act({ action: "link", itemId: f.itemId })} className="block w-full text-left text-sm px-2 py-1 rounded hover:bg-white/5">
                <span className="text-white">{f.name}</span> <span className="text-xs" style={muted}>{f.path}</span>
              </button>
            ))}
            {found.length === 0 && <p className="text-xs px-2" style={muted}>No folders match.</p>}
          </div>
        </div>
      )}
      {msg && <div className="text-xs" style={muted}>{msg}</div>}
    </div>
  );
}
