"use client";

// Replacing TeamTrack, stage 1c (7 Dec 2026): on the Crew page, people who signed up through the public
// link and confirmed their email. Anyone with the Crew area approves (as freelancer or crew) or declines.
import { useEffect, useState } from "react";
import Link from "next/link";
import { fmtDate } from "@/lib/format";
import { confirmDialog } from "@/components/Dialogs";
import { WORKS_FOR, type DirectoryType, type WorksFor } from "@/lib/crewCore";

type Signup = {
  id: number; name: string; email: string; phone: string | null; discipline: string; skills: string[]; grades?: { skill: string; level: string }[]; workerType: string; typeLabel: string;
  worksFor: string; company: string | null; basedIn: string | null; message: string | null; confirmedAt: string; already: { id: number; name: string } | null;
  form?: string; tws?: string[] | null; // TWS freelancer form (10 Dec 2026): tagged TWS, with its answers as plain lines
};
const muted = { color: "var(--psg-muted)" };

// start: which forms to show first ("tws" on the TWS space's Freelancer sign-ups page, 17 Dec 2026)
export default function CrewSignups({ open: startOpen = false, onAdded, start = "all" }: { open?: boolean; onAdded?: () => void; start?: "all" | "psg" | "tws" }) {
  const [list, setList] = useState<Signup[] | null>(null);
  const [canDecide, setCanDecide] = useState(false);
  const [open, setOpen] = useState(startOpen);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [types, setTypes] = useState<Record<number, DirectoryType>>({});
  const [copied, setCopied] = useState("");
  const [show, setShow] = useState<"all" | "psg" | "tws">(start);

  useEffect(() => {
    fetch("/api/crew/signups").then(r => (r.ok ? r.json() : null)).then(d => { if (d) { setList(d.signups); setCanDecide(d.canDecide); } }).catch(() => {});
  }, []);
  if (!list) return null;

  // Two forms (8 Dec 2026): crew paid by self-bill, and freelancers who invoice
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const links = [
    { key: "crew", label: "Crew (paid by self-bill)", url: `${origin}/join-crew` },
    { key: "freelancer", label: "Freelancers (who invoice us)", url: `${origin}/join-freelancers` },
    { key: "tws", label: "TWS workshop freelancers", url: `${origin}/join-tws` },
  ];
  const isTws = (s: Signup) => s.form === "tws";
  const twsCount = list.filter(isTws).length;
  const shown = list.filter(s => show === "all" || (show === "tws") === isTws(s));
  async function copy(key: string, url: string) {
    try { await navigator.clipboard.writeText(url); setCopied(key); setTimeout(() => setCopied(""), 2000); } catch { /* the link is shown to copy by hand */ }
  }
  async function decide(s: Signup, action: "approve" | "decline") {
    if (action === "decline" && !await confirmDialog(`Decline ${s.name}? What they sent is deleted.`, { danger: true, confirmLabel: "Decline" })) return;
    setBusy(s.id);
    setError("");
    try {
      const r = await fetch(`/api/crew/signups/${s.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, workerType: types[s.id] ?? (s.workerType === "crew" ? "crew" : "freelancer") }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "That didn't work. Try again."); return; }
      setList(d.signups);
      if (action === "approve") onAdded?.();
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Sign-ups" className="rounded-lg border" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: list.length ? "rgba(234,179,8,0.4)" : "var(--psg-card-border)" }}>
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left">
        <span className="font-semibold text-white">{open ? "▾" : "▸"} Sign-ups {list.length > 0 && <span className="ml-1 text-xs px-2 py-0.5 rounded-full bg-yellow-900/60 text-yellow-300">{list.length} waiting</span>}</span>
        <span className="text-xs" style={muted}>From the public join links</span>
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3">
          <div className="space-y-1.5 text-sm">
            <p style={muted}>Share the right link with anyone who wants to work with us:</p>
            {links.map(l => (
              <div key={l.key} className="flex items-center gap-2 flex-wrap">
                <span className="text-white min-w-[13rem]">{l.label}</span>
                <code className="px-2 py-1 rounded bg-white/5 text-white select-all break-all">{l.url}</code>
                <button onClick={() => copy(l.key, l.url)} className="text-blue-400 hover:text-blue-300">{copied === l.key ? "Copied" : "Copy"}</button>
              </div>
            ))}
          </div>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          {twsCount > 0 && twsCount < list.length && (
            <div role="group" aria-label="Show sign-ups from" className="flex items-center gap-1 text-sm">
              {([["all", `All (${list.length})`], ["psg", `PSG forms (${list.length - twsCount})`], ["tws", `TWS form (${twsCount})`]] as const).map(([k, l]) => (
                <button key={k} aria-pressed={show === k} onClick={() => setShow(k)} className="px-2.5 py-1 rounded border" style={show === k ? { backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" } : { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{l}</button>
              ))}
            </div>
          )}
          {list.length === 0 ? <p className="text-sm" style={muted}>Nobody waiting. Sign-ups show here once they&apos;ve confirmed their email.</p> : (
            <ul className="space-y-3">
              {shown.map(s => (
                <li key={s.id} className="rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <p className="text-white font-medium">{isTws(s) && <span className="mr-1.5 align-middle text-[11px] font-semibold px-1.5 py-0.5 rounded bg-amber-900/60 text-amber-200">TWS form</span>}{s.name} <span className="text-sm font-normal" style={muted}>· {s.discipline}{s.skills.length ? `, also ${s.skills.join(", ")}` : ""}</span></p>
                      <p className="text-xs break-all" style={muted}>{s.email}{s.phone ? ` · ${s.phone}` : ""}{s.company ? ` · ${s.company}` : ""}{s.basedIn ? ` · ${s.basedIn}` : ""}</p>
                      <p className="text-xs" style={muted}>Wants: {s.typeLabel} · {WORKS_FOR[s.worksFor as WorksFor] ?? s.worksFor} · confirmed {fmtDate(s.confirmedAt)}</p>
                    </div>
                  </div>
                  {!!s.tws?.length && <ul className="text-sm space-y-0.5" style={muted} aria-label={`${s.name}'s workshop answers`}>{s.tws.map(l => <li key={l}>{l}</li>)}</ul>}
                  {!!s.grades?.length && <p className="text-sm" style={muted}>Their own grades: {s.grades.map(g => `${g.skill} ${g.level}`).join(" · ")}</p>}
                  {s.message && <p className="text-sm whitespace-pre-wrap" style={muted}>&ldquo;{s.message}&rdquo;</p>}
                  {s.already && <p className="text-xs text-yellow-300">Already in the directory as <Link href={`/crew/${s.already.id}`} className="underline">{s.already.name}</Link>.</p>}
                  {canDecide && (
                    <div className="flex items-center gap-3 flex-wrap text-sm">
                      <label className="flex items-center gap-2" style={muted}>Add as
                        <select aria-label={`Add ${s.name} as`} value={types[s.id] ?? (s.workerType === "crew" ? "crew" : "freelancer")} onChange={e => setTypes(t => ({ ...t, [s.id]: e.target.value as DirectoryType }))} className="rounded px-2 py-1 text-sm text-white border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }}>
                          <option value="freelancer">Freelancer</option>
                          <option value="crew">Crew</option>
                        </select>
                      </label>
                      <button disabled={busy === s.id} onClick={() => decide(s, "approve")} className="text-white px-3 py-1.5 rounded disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Approve</button>
                      <button disabled={busy === s.id} onClick={() => decide(s, "decline")} className="text-red-400 hover:text-red-300">Decline</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs" style={muted}>Approving adds them to the directory and emails them a private link (14 days) to add their private details. From the TWS form, their tickets go onto their record marked &ldquo;card not seen yet&rdquo; and their answers into their notes. Declining deletes what they sent.</p>
        </div>
      )}
    </section>
  );
}
