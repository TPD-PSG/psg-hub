// Recruitment (build plan, 10 Dec 2026): the small pieces every Recruitment screen shares, in the
// Hub's look (navy cards, pale-blue buttons, muted labels).
import Link from "next/link";

export const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
export const muted = { color: "var(--psg-muted)" };
export const field = "text-sm rounded px-2 py-1.5 border w-full";
export const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };

export const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "");
export const shortDay = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
export const dateInput = (d: string | null) => (d ? d.slice(0, 10) : "");
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const TONE = {
  good: { background: "#123B2C", color: "#7FE0A8" },
  warn: { background: "#2A2410", color: "#F2C46B" },
  bad: { background: "#3A1820", color: "#FFB4A8" },
  none: { background: "rgba(255,255,255,0.06)", color: "var(--psg-muted)" },
};
export function Badge({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) {
  return <span className="text-xs font-bold px-2.5 py-0.5 whitespace-nowrap" style={TONE[tone]}>{children}</span>;
}

export function Btn({ onClick, children, kind = "outline", disabled, type = "button" }: { onClick?: () => void; children: React.ReactNode; kind?: "outline" | "primary"; disabled?: boolean; type?: "button" | "submit" }) {
  return <button type={type} onClick={onClick} disabled={disabled} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={kind === "primary" ? primary : outline}>{children}</button>;
}
export function BtnLink({ href, children, kind = "outline" }: { href: string; children: React.ReactNode; kind?: "outline" | "primary" }) {
  return <Link href={href} className="inline-block text-sm font-bold px-3 py-1.5 no-underline" style={kind === "primary" ? primary : outline}>{children}</Link>;
}

export function Tile({ label, value, sub, alert }: { label: string; value: string | number; sub: string; alert?: boolean }) {
  return (
    <section className="rounded-xl border px-4 py-3" style={{ ...card, ...(alert ? { borderColor: "rgba(242,196,107,0.6)" } : {}) }} aria-label={label}>
      <div className="text-[11px] uppercase tracking-wider" style={muted}>{label}</div>
      <div className="text-2xl font-semibold tabular-nums text-white mt-1">{value}</div>
      <div className="text-xs" style={muted}>{sub}</div>
    </section>
  );
}

export function Panel({ title, children, note, actions }: { title: string; children: React.ReactNode; note?: string; actions?: React.ReactNode }) {
  return (
    <section className="rounded-xl border px-4 py-3" style={card} aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h2 className="text-base font-bold text-white m-0">{title}</h2>
        {actions}
      </div>
      {note && <p className="text-xs m-0 mb-2" style={muted}>{note}</p>}
      {children}
    </section>
  );
}

/** "Production Solutions Group careers page" is long for a list line. */
export const sourceLabelShort = (s: string) => s.replace("Production Solutions Group careers page", "PSG careers page");
