// Recruitment (build plan stage 1, 10 Dec 2026): the section's heading, its pages and the company
// filter (All, Production Solutions Group, The Workshop Stoke), the same on every screen. The filter
// is ?company=PSG or TWS and carries across pages.
import Link from "next/link";

// The section's pages; later stages add theirs here (and to lib/newLookNav.ts and components/Sidebar.tsx)
export const REC_PAGES = [
  { href: "/recruitment", label: "Overview" },
  { href: "/recruitment/jobs", label: "Jobs" },
  { href: "/recruitment/applicants", label: "Applicants" },
  { href: "/recruitment/starters", label: "New starters" },
  { href: "/recruitment/pool", label: "Talent pool" },
  { href: "/recruitment/reports", label: "Reports" },
  { href: "/recruitment/boards", label: "Job boards" },
  { href: "/recruitment/settings", label: "Templates and approvers" },
];

type Company = { code: string; name: string };

export default function RecHeader({ on, company, companies, actions, filter = true }: { on: string; company: string | null; companies: Company[]; actions?: React.ReactNode; filter?: boolean }) {
  const q = (code: string | null) => (code ? `?company=${code}` : "");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">Recruitment</h1>
          <p className="text-sm m-0 mt-1" style={{ color: "var(--psg-muted)" }}>Every job, applicant and new starter for Production Solutions Group and The Workshop Stoke.</p>
        </div>
        {actions}
      </div>
      <nav aria-label="Recruitment pages" className="flex flex-wrap gap-1 border-b" style={{ borderColor: "#22307A" }}>
        {REC_PAGES.map(t => (
          <Link key={t.href} href={t.href + q(company)} aria-current={on === t.href ? "page" : undefined}
            className="px-3 py-2 text-sm font-semibold no-underline"
            style={on === t.href ? { color: "#fff", borderBottom: "3px solid #C9D2F0" } : { color: "var(--psg-muted)", borderBottom: "3px solid transparent" }}>
            {t.label}
          </Link>
        ))}
      </nav>
      {filter && companies.length > 1 && (
        <nav aria-label="Company" className="flex flex-wrap gap-1.5">
          {[{ code: null, name: "All companies" }, ...companies].map(c => {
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
