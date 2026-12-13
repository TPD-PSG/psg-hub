"use client";

// The Apps space's small shared pieces (13 Dec 2026): cards, tiles, panels, the app's colour dot, links that only
// go to an app's own site (checked on the server), a side panel, and loading the overview with a Refresh button.
import { useCallback, useId, useRef, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import { fmtMoney, fmtTime } from "@/lib/format";
import { useDialogFocus } from "@/components/useDialogFocus";
import type { AppsOverview } from "@/lib/appsFeedCore";

export const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
export const muted = { color: "var(--psg-muted)" };
export const bad = { color: "#FFB4A8" };
export const good = { color: "#7FD1A3" };
export const inputCls = "w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
export const inputStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
export const btnGhost = "inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold rounded-lg border text-white disabled:opacity-60";
export const btnGhostStyle = { borderColor: "var(--psg-card-border)", background: "transparent" };
export const btnSolid = "inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg text-white disabled:opacity-60";
export const btnSolidStyle = { background: "var(--psg-accent, #3B5BDB)" };
export const gbp = (pence: number, whole = false) => fmtMoney(pence / 100, { whole });

export function Tile({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <section className="rounded-xl border px-4 py-3" style={card} aria-label={label}>
      <div className="text-[11px] uppercase tracking-wider" style={muted}>{label}</div>
      <div className="text-2xl font-semibold tabular-nums text-white mt-1">{value}</div>
      <div className="text-xs" style={muted}>{sub}</div>
    </section>
  );
}

export function Panel({ title, children, note, right }: { title: string; children: React.ReactNode; note?: string; right?: React.ReactNode }) {
  return (
    <section className="rounded-xl border px-4 py-3" style={card} aria-label={title}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-base font-bold text-white m-0 mb-1">{title}</h2>
        {right}
      </div>
      {note && <p className="text-xs m-0 mb-2" style={muted}>{note}</p>}
      {children}
    </section>
  );
}

export const Dot = ({ colour }: { colour: string }) => <span aria-hidden className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ background: colour }} />;

export function OpenLink({ href, label, text = "Open" }: { href: string; label: string; text?: string }) {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold no-underline" style={{ color: "#C9D2F0" }} aria-label={label}>
      {text} <ExternalLink size={12} aria-hidden />
    </a>
  );
}

/** The page's title band with the four apps' colours and a Refresh button. */
export function PageHead({ title, sub, onRefresh, busy, at }: { title: string; sub: string; onRefresh?: () => void; busy?: boolean; at?: string | null }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">{title}</h1>
        <p className="text-sm m-0 mt-1" style={muted}>{sub}</p>
      </div>
      {onRefresh && (
        <div className="text-right">
          <button type="button" onClick={onRefresh} disabled={busy} className={btnGhost} style={{ ...btnGhostStyle, cursor: busy ? "wait" : "pointer" }}>
            <RefreshCw size={14} aria-hidden className={busy ? "animate-spin" : undefined} /> {busy ? "Refreshing…" : "Refresh"}
          </button>
          {at && <div className="text-[11px] mt-1" style={muted}>Updated {fmtTime(at)}</div>}
        </div>
      )}
    </header>
  );
}

/** The overview, loaded on the server first, with Refresh (fresh from the apps). */
export function useOverview(initial: AppsOverview | null) {
  const [data, setData] = useState<AppsOverview | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initial ? null : "Couldn't load the apps. Press Refresh to try again.");
  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/apps/overview?fresh=1", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || !Array.isArray(json.apps)) throw new Error(typeof json?.error === "string" ? json.error : "Couldn't load the apps");
      setData(json as AppsOverview);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the apps");
    } finally {
      setBusy(false);
    }
  }, []);
  return { data, busy, error, refresh };
}

/** A panel that slides in from the right (keyboard focus moves in and back, Escape closes). */
export function SidePanel({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useDialogFocus(box, onClose);
  return (
    <div className="fixed inset-0 z-50 flex justify-end" style={{ background: "rgba(0,0,0,0.55)" }} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id} className="w-full max-w-xl h-full overflow-y-auto border-l" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 px-5 py-4 border-b" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
          <h2 id={id} className="font-semibold text-white m-0 text-base">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-xl leading-none" style={muted}>×</button>
        </div>
        <div className="px-5 py-4 space-y-4">{children}</div>
      </div>
    </div>
  );
}

/** One requestId per distinct thing sent: sending the same again reuses it (so the app does it once). */
export function useRequestId() {
  const last = useRef<{ key: string; id: string } | null>(null);
  return {
    idFor(payload: unknown) {
      const key = JSON.stringify(payload);
      if (last.current?.key !== key) last.current = { key, id: crypto.randomUUID() };
      return last.current.id;
    },
    reset() { last.current = null; },
  };
}
