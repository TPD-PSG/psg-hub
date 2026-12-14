// The alerts strip on Home (14 Dec 2026): overspends, renewals, certs and imports in one line, each a
// link to where it's dealt with. Nothing shows when nothing's wrong.
import Link from "next/link";
import type { HomeAlert } from "@/lib/homeAlertsCore";

const TONE = { bad: { bg: "rgba(239,68,68,0.14)", fg: "#fca5a5", border: "rgba(239,68,68,0.45)" }, warn: { bg: "rgba(245,158,11,0.14)", fg: "#fcd34d", border: "rgba(245,158,11,0.45)" } };

export default function HomeAlertsStrip({ alerts, look = "classic" }: { alerts: HomeAlert[]; look?: "classic" | "new" }) {
  if (!alerts.length) return null;
  return (
    <nav aria-label="Alerts" className={`flex flex-wrap items-center gap-2 ${look === "classic" ? "mb-5" : ""}`}>
      <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: look === "new" ? "var(--nl-text-muted)" : "var(--psg-muted)" }}>Alerts</span>
      {alerts.map(a => {
        const t = look === "new" ? null : TONE[a.tone];
        return (
          <Link key={a.key} href={a.href} className={look === "new" ? `nl-chip nl-chip-${a.tone} no-underline` : "text-xs px-2.5 py-1 rounded-full border no-underline hover:opacity-90"}
            style={t ? { backgroundColor: t.bg, color: t.fg, borderColor: t.border } : undefined}>
            {a.tone === "bad" ? "⚠ " : ""}{a.text}
          </Link>
        );
      })}
    </nav>
  );
}
