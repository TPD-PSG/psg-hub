// Group Health & Safety (build plan stage 1, 10 Dec 2026): the section's heading, its pages and the
// company filter, the same on every H&S screen. The filter is ?company=CODE and carries across pages.
import Link from "next/link";

// The section's pages; later stages add theirs here (and to lib/newLookNav.ts and components/Sidebar.tsx)
export const HS_PAGES = [
  { href: "/health-safety", label: "Overview" },
  { href: "/health-safety/policy", label: "Policy and arrangements" },
  { href: "/health-safety/risk-assessments", label: "Risk assessments" },
  { href: "/health-safety/show-rams", label: "Show RAMS and CPPs" },
  { href: "/health-safety/training", label: "Training and tickets" },
  { href: "/health-safety/checks", label: "Inspections and checks" },
  { href: "/health-safety/incidents", label: "Incidents and actions" },
  { href: "/health-safety/toolbox", label: "Toolbox talks" },
  { href: "/health-safety/me", label: "My H&S" },
];

type Company = { code: string; name: string };

export default function HsHeader({ on, company, companies, actions }: { on: string; company: string | null; companies: Company[]; actions?: React.ReactNode }) {
  const q = (code: string | null) => (code ? `?company=${code}` : "");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">Health &amp; Safety</h1>
          <p className="text-sm m-0 mt-1" style={{ color: "var(--psg-muted)" }}>One place for the whole group: policy, risk assessments, training, checks and incidents.</p>
        </div>
        {actions}
      </div>
      <nav aria-label="Health and safety pages" className="flex flex-wrap gap-1 border-b" style={{ borderColor: "#22307A" }}>
        {HS_PAGES.map(t => (
          <Link key={t.href} href={t.href + q(company)} aria-current={on === t.href ? "page" : undefined}
            className="px-3 py-2 text-sm font-semibold no-underline"
            style={on === t.href ? { color: "#fff", borderBottom: "3px solid #C9D2F0" } : { color: "var(--psg-muted)", borderBottom: "3px solid transparent" }}>
            {t.label}
          </Link>
        ))}
      </nav>
      {companies.length > 1 && (
        <nav aria-label="Company" className="flex flex-wrap gap-1.5">
          {[{ code: null, name: "Whole group" }, ...companies].map(c => {
            const here = company === c.code;
            return (
              <Link key={c.code ?? "all"} href={on + q(c.code)} aria-current={here ? "true" : undefined}
                className="px-3 py-1.5 text-xs font-bold no-underline"
                style={here ? { background: "#C9D2F0", color: "#000C3B" } : { border: "1px solid #22307A", color: "var(--psg-muted)" }}>
                {c.name}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
