"use client";
// Copies of what the Hub sent out (19 Dec 2026, Toby: "we should probably keep copies of everything we send
// out"): every email with a document attached, kept as it went. SentDocumentsTab is Finance's list to search;
// SentCopies shows one record's (an invoice's) under it.
import { useCallback, useEffect, useState } from "react";

type Att = { id: number; name: string; size: number };
type Doc = { id: number; rebuilt?: boolean; kind: string; kindLabel: string; subject: string; sentTo: string; cc: string | null; fromAddr: string | null; by: string | null; sentAt: string; attachments: Att[] };
type Full = Doc & { html: string };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const when = (s: string) => new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const fileUrl = (d: number, a: number) => `/api/sent-documents/${d}?file=${a}`;

/** The email as it went: who to, the message and its files. */
function SentEmail({ id, onClose }: { id: number; onClose: () => void }) {
  const [d, setD] = useState<Full | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    fetch(`/api/sent-documents/${id}`).then(async r => (r.ok ? setD(await r.json()) : setErr((await r.json().catch(() => ({}))).error ?? "It couldn't be opened")));
  }, [id]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-3xl rounded-lg border p-4 space-y-3" style={card} onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-white font-semibold break-words">{d?.subject ?? "Sent email"}</h3>
            {d && <p className="text-xs mt-1" style={muted}>{d.kindLabel} · sent {when(d.sentAt)}{d.by ? ` by ${d.by}` : " by the Hub"}</p>}
            {d?.rebuilt && <p className="text-xs mt-1" style={{ color: "#f59e0b" }}>Filled in afterwards from the Hub&apos;s records: it went before copies were kept, so this isn&apos;t the email itself.</p>}
          </div>
          <button onClick={onClose} className="text-sm underline" style={muted}>Close</button>
        </div>
        {err && <p className="text-sm text-red-400">{err}</p>}
        {d && <>
          <dl className="text-sm grid grid-cols-[auto,1fr] gap-x-3 gap-y-1">
            <dt style={muted}>To</dt><dd className="text-white break-words">{d.sentTo}</dd>
            {d.cc && <><dt style={muted}>Copied to</dt><dd className="text-white break-words">{d.cc}</dd></>}
            {d.fromAddr && <><dt style={muted}>From</dt><dd className="text-white break-words">{d.fromAddr}</dd></>}
          </dl>
          {d.attachments.length > 0 && <ul className="text-sm space-y-1">
            {d.attachments.map(a => <li key={a.id}><a href={fileUrl(d.id, a.id)} target="_blank" rel="noreferrer" className="underline text-blue-300">{a.name}</a> <span style={muted}>({kb(a.size)})</span></li>)}
          </ul>}
          <iframe title="The email as it was sent" sandbox="" srcDoc={d.html} className="w-full rounded bg-white" style={{ height: 420, border: 0 }} />
        </>}
      </div>
    </div>
  );
}

/** One record's sent copies, e.g. <SentCopies refKey={`invoice:${id}`} /> on an invoice. */
export function SentCopies({ refKey, title = "What was sent" }: { refKey: string; title?: string }) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    fetch(`/api/sent-documents?ref=${encodeURIComponent(refKey)}`).then(r => (r.ok ? r.json() : { docs: [] })).then(j => setDocs(j.docs ?? [])).catch(() => setDocs([]));
  }, [refKey]);
  if (!docs?.length) return null;
  return (
    <div className="space-y-1">
      <p className="text-xs uppercase tracking-wide" style={muted}>{title}</p>
      <ul className="text-sm space-y-1">
        {docs.map(d => <li key={d.id}>
          <button onClick={() => setOpen(d.id)} className="underline text-blue-300 text-left">View what was sent {when(d.sentAt)}</button>
          <span style={muted}> to {d.sentTo}{d.by ? `, by ${d.by}` : ""}{d.rebuilt ? " (filled in afterwards)" : ""}</span>
        </li>)}
      </ul>
      {open && <SentEmail id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export default function SentDocumentsTab() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [kinds, setKinds] = useState<{ key: string; label: string }[]>([]);
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(true);
  const [open, setOpen] = useState<number | null>(null);
  const [test, setTest] = useState("");
  const load = useCallback(async (before?: number) => {
    setBusy(true);
    const p = new URLSearchParams({ ...(kind ? { kind } : {}), ...(q.trim() ? { q: q.trim() } : {}), ...(before ? { before: String(before) } : {}) });
    const j = await fetch(`/api/sent-documents?${p}`).then(r => r.json()).catch(() => ({ docs: [], more: false, kinds: [] }));
    setDocs(prev => (before ? [...prev, ...j.docs] : j.docs)); setMore(!!j.more); if (j.kinds?.length) setKinds(j.kinds); setBusy(false);
  }, [kind, q]);
  useEffect(() => { const t = setTimeout(() => load(), 250); return () => clearTimeout(t); }, [load]);
  const sendTest = async () => {
    setTest("Sending…");
    const r = await fetch("/api/sent-documents/test", { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setTest(r.ok ? `Sent to ${j.to}. Its copy is now at the top of the list.` : j.error ?? "It didn't send");
    if (r.ok) load();
  };
  return (
    <div className="space-y-3">
      <p className="text-sm" style={muted}>A copy of every email the Hub sends out with a document attached, as it went: who it went to, the message and the files exactly as attached. Kept from 19 December 2026; invoices, statements, reminders and remittances sent before then are filled in from the Hub&apos;s records and marked &quot;filled in afterwards&quot;.</p>
      <div className="flex flex-wrap gap-2">
        <select value={kind} onChange={e => setKind(e.target.value)} className={inp} style={inpStyle} aria-label="Kind">
          <option value="">Everything</option>
          {kinds.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}
        </select>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search who to, or the subject" className={`${inp} w-72 max-w-full`} style={inpStyle} />
        <button onClick={sendTest} className="text-sm underline text-blue-300">Email me a test</button>
        {test && <span className="text-sm" style={muted}>{test}</span>}
      </div>
      <div className="rounded-lg border overflow-x-auto" style={card}>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs uppercase" style={muted}><th className="p-2">Sent</th><th className="p-2">What</th><th className="p-2">Subject</th><th className="p-2">To</th><th className="p-2">Files</th></tr></thead>
          <tbody>
            {docs.map(d => <tr key={d.id} className="border-t cursor-pointer hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)" }} onClick={() => setOpen(d.id)}>
              <td className="p-2 whitespace-nowrap text-white">{when(d.sentAt)}<div className="text-xs" style={muted}>{d.by ?? "the Hub"}</div></td>
              <td className="p-2 whitespace-nowrap text-white">{d.kindLabel}{d.rebuilt && <div className="text-xs" style={{ color: "#f59e0b" }}>filled in afterwards</div>}</td>
              <td className="p-2 text-white">{d.subject}</td>
              <td className="p-2 text-white break-all">{d.sentTo}{d.cc ? <div className="text-xs" style={muted}>cc {d.cc}</div> : null}</td>
              <td className="p-2" style={muted}>{d.attachments.length || "none"}</td>
            </tr>)}
            {!docs.length && !busy && <tr><td colSpan={5} className="p-4 text-center" style={muted}>Nothing sent yet that matches.</td></tr>}
          </tbody>
        </table>
      </div>
      {more && <button disabled={busy} onClick={() => load(docs[docs.length - 1]?.id)} className="text-sm underline text-blue-300">Show older</button>}
      {open && <SentEmail id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
