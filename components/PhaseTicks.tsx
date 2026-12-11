"use client";

// Group H&S (11 Dec 2026): tick the show phases a library risk assessment goes into (one copy per phase).
import { PHASES } from "@/lib/hsShowCore";

export function PhaseTicks({ value, onChange, compact }: { value: string[]; onChange: (v: string[]) => void; compact?: boolean }) {
  const toggle = (k: string) => onChange(value.includes(k) ? value.filter(x => x !== k) : PHASES.map(p => p.key).filter(x => x === k || value.includes(x)));
  return (
    <div className={`flex flex-wrap gap-1.5 ${compact ? "" : "mt-1"}`} role="group" aria-label="Phases">
      {PHASES.map(p => {
        const on = value.includes(p.key);
        return (
          <label key={p.key} className="inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded cursor-pointer"
            style={on ? { background: "#C9D2F0", color: "#000C3B", fontWeight: 700 } : { border: "1px solid var(--psg-card-border)", color: "#C9D2F0" }}>
            <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(p.key)} />
            {on ? "✓ " : ""}{p.label}
          </label>
        );
      })}
    </div>
  );
}
