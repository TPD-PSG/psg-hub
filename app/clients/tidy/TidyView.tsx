"use client";
// Tidy clients (13 Dec 2026). Duplicates: look-alike pairs, merge one into the other (admins) or say they're
// different. Companies House: clients missing a company number or address, matched one at a time; only
// blanks are filled unless you tick to replace the address.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { alertDialog, confirmDialog } from "@/components/Dialogs";

type Side = { id: number; name: string; accountRef: string | null; companyNumber: string | null; archived: boolean };
type Pair = { why: string; a: Side; b: Side };
type Preview = { keep: { id: number; name: string }; drop: { id: number; name: string }; moves: { label: string; n: number }[]; filled: string[]; clashes: { field: string; keep: string; drop: string }[] };
type Client = { id: number; name: string; address: string | null; companyNumber: string | null; archivedAt: string | null; chCheckedAt?: string | null };
type Company = { number: string; name: string; status: string; address: string; created: string | null };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const btn = "text-xs px-3 py-1.5 rounded border hover:bg-white/5";
const btnStyle = { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" };
const blue = { backgroundColor: "var(--psg-blue)" };

export default function TidyView({ admin }: { admin: boolean }) {
  const [tab, setTab] = useState<"dupes" | "ch">(admin ? "dupes" : "ch");
  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <Link href="/clients" className="text-xs" style={muted}>← Clients</Link>
        <h1 className="text-2xl font-bold text-white mt-1">Tidy clients</h1>
      </div>
      <div role="tablist" aria-label="Tidy" className="flex flex-wrap gap-x-5 gap-y-1 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
        {([["dupes", "Duplicates"], ["ch", "Companies House check"]] as const).filter(([k]) => admin || k === "ch").map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className="pb-2 -mb-px text-sm border-b-2" style={{ borderColor: tab === k ? "var(--psg-blue)" : "transparent", color: tab === k ? "#fff" : "var(--psg-muted)", fontWeight: tab === k ? 600 : 400 }}>{label}</button>
        ))}
      </div>
      {tab === "dupes" && admin ? <Duplicates /> : <CompaniesHouseCheck />}
    </div>
  );
}

function Duplicates() {
  const [pairs, setPairs] = useState<Pair[] | null>(null);
  const [total, setTotal] = useState(0);
  const [merging, setMerging] = useState<{ pair: Pair; keep: Side; drop: Side; preview: Preview | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    fetch("/api/clients/duplicates", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(j => { setPairs(j?.pairs ?? []); setTotal(j?.total ?? 0); }).catch(() => setPairs([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function pick(pair: Pair, keep: Side, drop: Side) {
    setMerging({ pair, keep, drop, preview: null });
    const r = await fetch("/api/clients/merge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keepId: keep.id, dropId: drop.id, preview: true }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (!r?.ok) { setMerging(null); await alertDialog(j?.error ?? "Couldn't check that merge"); load(); return; }
    setMerging({ pair, keep, drop, preview: j });
  }
  async function merge() {
    if (!merging?.preview) return;
    if (!(await confirmDialog(`Merge "${merging.drop.name}" into "${merging.keep.name}"? Everything moves across and "${merging.drop.name}" is deleted. This can't be undone.`))) return;
    setBusy(true);
    const r = await fetch("/api/clients/merge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keepId: merging.keep.id, dropId: merging.drop.id }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { await alertDialog((await r?.json().catch(() => ({})))?.error ?? "That merge didn't work"); return; }
    setMerging(null); load();
  }
  async function different(p: Pair) {
    const r = await fetch("/api/clients/duplicates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aId: p.a.id, bId: p.b.id }) }).catch(() => null);
    if (!r?.ok) { await alertDialog("That didn't save"); return; }
    load();
  }
  const side = (s: Side) => (
    <div className="min-w-0">
      <Link href={`/clients/${s.id}`} className="text-sm text-white hover:underline">{s.name}</Link>
      {s.archived && <span className="ml-1.5 text-[10px] uppercase" style={muted}>archived</span>}
      <div className="text-xs" style={muted}>{[s.accountRef ? `Sage ${s.accountRef}` : null, s.companyNumber ? `Co. ${s.companyNumber}` : null].filter(Boolean).join(" · ") || "no Sage code or company number"}</div>
    </div>
  );

  if (!pairs) return <p className="text-sm" style={muted}>Looking for look-alikes…</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm" style={muted}>Clients that look like the same company: the same company number or Sage code, the same name apart from Ltd or The, or nearly the same spelling. Merge one into the other, or say they&apos;re different so the pair stops showing.{total > pairs.length ? ` Showing the first ${pairs.length} of ${total}.` : ""}</p>
      {!pairs.length && <p className="text-sm text-white">No look-alikes. 🎉</p>}
      {pairs.map(p => (
        <div key={`${p.a.id}-${p.b.id}`} className="rounded-lg border p-3 space-y-2" style={card}>
          <div className="text-xs" style={{ color: "#fbbf24" }}>{p.why}</div>
          <div className="grid sm:grid-cols-2 gap-3">{side(p.a)}{side(p.b)}</div>
          {merging && merging.pair === p ? (
            <div className="rounded border p-3 text-sm space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
              <div className="text-white">Keep <b>{merging.keep.name}</b>, merge in <b>{merging.drop.name}</b></div>
              {!merging.preview ? <div style={muted}>Checking…</div> : <>
                <div style={muted}>Moves across: {merging.preview.moves.length ? merging.preview.moves.map(m => `${m.n} ${m.label}`).join(", ") : "nothing linked"}.</div>
                {!!merging.preview.filled.length && <div style={muted}>Fills in: {merging.preview.filled.join(", ")}.</div>}
                {!!merging.preview.clashes.length && <div style={{ color: "#fbbf24" }}>Both have a different {merging.preview.clashes.map(c => `${c.field} (keeping "${c.keep}", not "${c.drop}")`).join("; ")}.{merging.preview.clashes.some(c => c.field.includes("Sage")) ? " Merge the two accounts in Sage too." : ""}</div>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button type="button" disabled={busy} onClick={merge} className="text-xs px-3 py-1.5 rounded text-white disabled:opacity-50" style={blue}>{busy ? "Merging…" : "Merge"}</button>
                  <button type="button" onClick={() => pick(p, merging.drop, merging.keep)} className={btn} style={btnStyle}>Keep the other one instead</button>
                  <button type="button" onClick={() => setMerging(null)} className={btn} style={btnStyle}>Cancel</button>
                </div>
              </>}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => pick(p, p.a, p.b)} className={btn} style={btnStyle}>Keep {p.a.name}</button>
              <button type="button" onClick={() => pick(p, p.b, p.a)} className={btn} style={btnStyle}>Keep {p.b.name}</button>
              <button type="button" onClick={() => different(p)} className={btn} style={btnStyle}>Different companies</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function CompaniesHouseCheck() {
  const [clients, setClients] = useState<Client[] | null>(null);
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [matches, setMatches] = useState<Company[] | null>(null);
  const [on, setOn] = useState(true);
  const [q, setQ] = useState("");
  const [replace, setReplace] = useState(false);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    fetch("/api/clients", { cache: "no-store" }).then(r => (r.ok ? r.json() : [])).then(j => setClients(Array.isArray(j) ? j : [])).catch(() => setClients([]));
  }, []);
  useEffect(() => { load(); }, [load]);
  const todo = (clients ?? []).filter(c => !c.archivedAt && !c.chCheckedAt && (!c.companyNumber?.trim() || !c.address?.trim())).sort((a, b) => a.name.localeCompare(b.name));
  const left = todo.filter(c => !skipped.has(c.id));
  const cur = left[0] ?? null;

  const search = useCallback(async (text: string) => {
    setMatches(null); setErr("");
    const r = await fetch(`/api/companies-house?q=${encodeURIComponent(text)}`, { cache: "no-store" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (!r?.ok) { setErr(j?.error ?? "Couldn't reach Companies House"); setMatches([]); return; }
    if (j?.on === false) { setOn(false); setMatches([]); return; }
    setMatches((j?.companies ?? []).slice(0, 6));
  }, []);
  useEffect(() => {
    if (!cur) return;
    setQ(cur.name); setReplace(false); // eslint-disable-line react-hooks/set-state-in-effect -- a new client on screen starts a fresh search
    search(cur.name);
  }, [cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- only when the client changes

  async function save(body: Record<string, unknown>) {
    if (!cur) return;
    const r = await fetch(`/api/clients/${cur.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, chChecked: true }) }).catch(() => null);
    if (!r?.ok) { await alertDialog((await r?.json().catch(() => ({})))?.error ?? "That didn't save"); return; }
    setClients(cs => (cs ?? []).map(c => (c.id === cur.id ? { ...c, chCheckedAt: new Date().toISOString() } : c)));
  }
  function use(co: Company) {
    const body: Record<string, unknown> = { companyNumber: co.number };
    if (co.address && (!cur?.address?.trim() || replace)) body.address = co.address;
    save(body);
  }

  if (!clients) return <p className="text-sm" style={muted}>Loading…</p>;
  if (!on) return <p className="text-sm" style={muted}>The Companies House look-up isn&apos;t switched on for this Hub.</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm" style={muted}>Clients without a company number or an address, one at a time. Pick the right company to fill in its number and registered address; only blanks are filled unless you tick to replace their address. Councils, sole traders and companies abroad aren&apos;t on Companies House: mark them so they leave this list.</p>
      <p className="text-sm text-white">{left.length} to check{skipped.size ? ` (${skipped.size} skipped for now)` : ""}</p>
      {!cur ? <p className="text-sm text-white">All done. 🎉</p> : (
        <div className="rounded-lg border p-4 space-y-3" style={card}>
          <div>
            <Link href={`/clients/${cur.id}`} className="text-lg font-semibold text-white hover:underline">{cur.name}</Link>
            <div className="text-xs whitespace-pre-wrap" style={muted}>{cur.companyNumber ? `Company no. ${cur.companyNumber}` : "No company number"} · {cur.address?.trim() ? cur.address : "No address"}</div>
          </div>
          <form onSubmit={e => { e.preventDefault(); if (q.trim().length >= 2) search(q.trim()); }} className="flex gap-2">
            <input aria-label="Search Companies House" value={q} onChange={e => setQ(e.target.value)} className="flex-1 rounded px-3 py-2 text-sm text-white border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }} />
            <button type="submit" className={btn} style={btnStyle}>Search</button>
          </form>
          {cur.address?.trim() && <label className="flex items-center gap-2 text-xs" style={muted}><input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} /> Replace their address with the registered office</label>}
          {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
          {!matches ? <p className="text-sm" style={muted}>Searching Companies House…</p> : !matches.length ? <p className="text-sm" style={muted}>No matches. Try another name.</p> : (
            <ul className="divide-y rounded border" style={{ borderColor: "var(--psg-card-border)" }}>
              {matches.map(co => (
                <li key={co.number} className="px-3 py-2 flex items-start justify-between gap-3" style={{ borderColor: "var(--psg-card-border)" }}>
                  <div className="min-w-0 text-sm">
                    <div className="text-white">{co.name} <span className="text-xs" style={muted}>· {co.number}</span>{co.status && co.status !== "active" && <span className="ml-1 text-xs" style={{ color: "#fbbf24" }}>{co.status}</span>}</div>
                    <div className="text-xs" style={muted}>{co.address}</div>
                  </div>
                  <button type="button" onClick={() => use(co)} className="text-xs px-3 py-1.5 rounded text-white shrink-0" style={blue}>Use this</button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => save({})} className={btn} style={btnStyle}>Not on Companies House</button>
            <button type="button" onClick={() => setSkipped(s => new Set(s).add(cur.id))} className={btn} style={btnStyle}>Skip for now</button>
          </div>
        </div>
      )}
    </div>
  );
}
