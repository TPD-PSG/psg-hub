"use client";

// New matches from the platforms (4 Dec 2026): notices from Find a Tender and Contracts Finder that
// match our CPV codes or keywords, checked daily. Watch puts one on the board; Dismiss hides it.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Settings2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { alertDialog } from "@/components/Dialogs";
import { closeLabel, shortMoney } from "@/lib/tendersCore";
import { Countdown, Field, inp, type FeedState } from "./tenderUi";

const LABEL: Record<string, string> = { find_a_tender: "Find a Tender", contracts_finder: "Contracts Finder" };
const ago = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

export default function NewMatches({ initial }: { initial: FeedState }) {
  const router = useRouter();
  const [feeds, setFeeds] = useState(initial);
  const [checking, setChecking] = useState(initial.running);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  // While a check runs (it can take a few minutes), new matches appear as each chunk is read
  useEffect(() => {
    if (!checking) return;
    const t = setInterval(async () => {
      const d = await fetch("/api/tenders").then(r => (r.ok ? r.json() : null)).catch(() => null);
      if (!d?.feeds) return;
      setFeeds(f => ({ ...f, matches: d.feeds.matches, status: d.feeds.status }));
      if (!d.feeds.running) setChecking(false);
    }, 10_000);
    return () => clearInterval(t);
  }, [checking]);
  async function checkNow() {
    const res = await fetch("/api/tenders/feeds", { method: "POST" });
    if (!res.ok) return alertDialog((await res.json().catch(() => ({}))).error ?? "Couldn't check the feeds");
    setChecking(true);
  }
  async function act(id: number, action: "watch" | "dismiss") {
    setBusy(id);
    const res = await fetch(`/api/tenders/matches/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const d = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return alertDialog(d.error ?? "Couldn't do that");
    setFeeds(f => ({ ...f, matches: f.matches.filter(m => m.id !== id) }));
    if (action === "watch") router.refresh(); // the new card appears in Watching
  }

  const sources = Object.entries(feeds.status);
  return (
    <section className="nl-panel flex flex-col" aria-label="New matches from the platforms">
      <div className="flex flex-wrap items-center gap-2 px-4 pt-4 pb-2">
        <h2 className="m-0 font-bold" style={{ fontSize: 17 }}>New matches from the platforms{feeds.matches.length ? ` (${feeds.matches.length})` : ""}</h2>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" className="nl-btn nl-btn-outline" onClick={() => setEditing(true)}><Settings2 size={16} aria-hidden="true" />What to look for</button>
          <button type="button" className="nl-btn nl-btn-outline" onClick={checkNow} disabled={checking}><RefreshCw size={16} aria-hidden="true" className={checking ? "animate-spin" : undefined} />{checking ? "Checking… (a few minutes)" : "Check now"}</button>
        </div>
      </div>
      {feeds.matches.length === 0 ? (
        <p className="m-0 px-4 pb-3 text-sm" style={{ color: "var(--nl-text-muted)" }}>Nothing new to look at. {sources.length ? "New notices that match will show here." : "The first check runs tonight, or choose Check now."}</p>
      ) : (
        <ul className="m-0 p-0 list-none">
          {feeds.matches.map(m => (
            <li key={m.id} className="flex flex-col gap-2 px-4 py-3" style={{ borderTop: "1px solid var(--nl-border)" }}>
              <div className="flex flex-wrap items-start gap-3">
                <div className="flex flex-col gap-1 min-w-0 flex-1" style={{ minWidth: 220 }}>
                  <button type="button" className="text-left font-bold text-sm nl-focus" style={{ color: "var(--nl-text)", background: "none", border: 0, padding: 0, cursor: "pointer" }} aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>{m.title}</button>
                  <span className="text-xs" style={{ color: "var(--nl-text-muted)" }}>
                    {[m.buyer, LABEL[m.source] ?? m.source, m.closesAt ? `closes ${closeLabel(m.closesAt)}` : null, m.matchedOn ? `matched on ${m.matchedOn}` : null].filter(Boolean).join(" · ")}
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    <Countdown closesAt={m.closesAt} />
                    {m.value != null && <span className="nl-chip">{shortMoney(m.value)}</span>}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {m.noticeUrl && <a href={m.noticeUrl} target="_blank" rel="noopener noreferrer" className="nl-btn nl-btn-outline">Notice</a>}
                  <button type="button" className="nl-btn nl-btn-outline" disabled={busy === m.id} onClick={() => act(m.id, "watch")}>Watch</button>
                  <button type="button" className="nl-btn nl-btn-outline" disabled={busy === m.id} onClick={() => act(m.id, "dismiss")}>Dismiss</button>
                </div>
              </div>
              {open === m.id && <p className="m-0 text-sm whitespace-pre-wrap" style={{ color: "var(--nl-text-muted)" }}>{m.description ?? "No description on the notice."}{m.cpv ? `\n\nCPV: ${m.cpv}` : ""}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="m-0 px-4 py-3 text-xs" style={{ color: "var(--nl-text-muted)", borderTop: "1px solid var(--nl-border)" }}>
        Checked daily for {feeds.settings.cpv.length} CPV codes and {feeds.settings.keywords.length} keywords ({feeds.settings.keywords.slice(0, 6).join(", ")}{feeds.settings.keywords.length > 6 ? "…" : ""}).
        {sources.map(([k, s]) => <span key={k}> {LABEL[k] ?? k}: {s.ok ? `checked ${ago(s.lastTried)}` : `didn't answer at ${ago(s.lastTried)} (${s.error}); it will try again`}.</span>)}
      </p>

      {editing && <FeedSettings initial={feeds.settings} onClose={() => setEditing(false)} onSaved={s => { setFeeds(f => ({ ...f, settings: s })); setEditing(false); }} />}
    </section>
  );
}

function FeedSettings({ initial, onClose, onSaved }: { initial: FeedState["settings"]; onClose: () => void; onSaved: (s: FeedState["settings"]) => void }) {
  const [cpv, setCpv] = useState(initial.cpv.join("\n"));
  const [keywords, setKeywords] = useState(initial.keywords.join("\n"));
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal title="What to look for" onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={async e => {
        e.preventDefault();
        const res = await fetch("/api/tenders/feeds", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cpv, keywords }) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) return setErr(d.error ?? "Couldn't save");
        onSaved(d);
      }}>
        <p className="m-0 text-sm" style={{ color: "var(--nl-text-muted)" }}>A notice matches if it has one of these CPV codes (79952000 also covers 79952100), or one of the keywords in its title or description. Changes apply from the next check.</p>
        <Field label="CPV codes, one per line"><textarea style={{ ...inp, minHeight: 90, fontFamily: "monospace" }} value={cpv} onChange={e => setCpv(e.target.value)} /></Field>
        <Field label="Keywords, one per line"><textarea style={{ ...inp, minHeight: 140 }} value={keywords} onChange={e => setKeywords(e.target.value)} /></Field>
        {err && <p role="alert" className="m-0 text-sm" style={{ color: "var(--nl-bad)" }}>{err}</p>}
        <div className="flex gap-2 justify-end">
          <button type="button" className="nl-btn nl-btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" className="nl-btn nl-btn-primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
