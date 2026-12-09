"use client";
// Venue fit check part 2 (9 Dec 2026): a venue's result against the show's needs, with each size
// opened out: what the show needs, what the venue has, and by how much.
import { useState } from "react";
import { RESULT_TEXT, type CheckLine, type Result } from "@/lib/fitCheckCore";

export type FitResult = { result: Result | "none"; lines: CheckLine[]; counts: Record<Result, number> };

const COLOURS: Record<Result | "none", { fg: string; bg: string; border: string; mark: string }> = {
  pass: { fg: "#86efac", bg: "rgba(34,197,94,0.12)", border: "rgba(34,197,94,0.4)", mark: "✓" },
  tight: { fg: "#fcd34d", bg: "rgba(251,191,36,0.12)", border: "rgba(251,191,36,0.4)", mark: "!" },
  fail: { fg: "#fca5a5", bg: "rgba(239,68,68,0.12)", border: "rgba(239,68,68,0.45)", mark: "✕" },
  unknown: { fg: "#cbd5e1", bg: "rgba(148,163,184,0.12)", border: "rgba(148,163,184,0.4)", mark: "?" },
  none: { fg: "#cbd5e1", bg: "transparent", border: "rgba(148,163,184,0.3)", mark: "" },
};

export function badgeText(f: FitResult) {
  if (f.result === "unknown") return `${f.counts.unknown} ${f.counts.unknown === 1 ? "size" : "sizes"} not known`;
  if (f.result === "fail") return `Doesn't fit (${f.counts.fail})`;
  return RESULT_TEXT[f.result];
}

export function FitBadge({ fit, open, onToggle }: { fit: FitResult; open?: boolean; onToggle?: () => void }) {
  if (fit.result === "none") return null;
  const c = COLOURS[fit.result];
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} title="Venue fit: open to see each size"
      className="text-xs px-2 py-1 rounded border font-medium" style={{ color: c.fg, backgroundColor: c.bg, borderColor: c.border }}>
      <span aria-hidden>{c.mark} </span>Venue fit: {badgeText(fit)} {onToggle ? (open ? "▲" : "▼") : ""}
    </button>
  );
}

export function FitLines({ fit }: { fit: FitResult }) {
  if (!fit.lines.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead><tr style={{ color: "var(--psg-muted)" }}>
          <th className="text-left font-medium py-1 pr-3">Size</th><th className="text-left font-medium py-1 pr-3">Show needs</th>
          <th className="text-left font-medium py-1 pr-3">Venue has</th><th className="text-left font-medium py-1">Result</th>
        </tr></thead>
        <tbody>
          {fit.lines.map(l => {
            const c = COLOURS[l.result];
            return (
              <tr key={l.key} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                <td className="py-1.5 pr-3 text-white">{l.label}</td>
                <td className="py-1.5 pr-3 text-white">{l.need}</td>
                <td className="py-1.5 pr-3" style={{ color: l.have ? "white" : "var(--psg-muted)" }}>{l.have ?? "Not known"}</td>
                <td className="py-1.5" style={{ color: c.fg }}><span aria-hidden>{c.mark} </span>{RESULT_TEXT[l.result]} · <span style={{ color: "var(--psg-muted)" }}>{l.why}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The badge plus its opened-out list, for one tour stop. */
export function StopFit({ fit }: { fit: FitResult | undefined }) {
  const [open, setOpen] = useState(false);
  if (!fit || fit.result === "none") return null;
  return (
    <div className="mt-2 space-y-2">
      <FitBadge fit={fit} open={open} onToggle={() => setOpen(o => !o)} />
      {open && <FitLines fit={fit} />}
    </div>
  );
}
