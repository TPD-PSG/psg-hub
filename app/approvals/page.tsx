// Approvals (11 Dec 2026): one place for everything waiting for you to approve or sign off.
import Link from "next/link";
import { serverApi } from "@/lib/serverApi";
import type { ApprovalGroup } from "@/lib/approvals";

export const metadata = { title: "Approvals · PSG Hub" };
export const dynamic = "force-dynamic";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const DAY = 86_400_000;
const ymd = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const dayOf = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric", timeZone: "Europe/London" });
};
const ago = (iso: string) => {
  const days = Math.round((Date.parse(ymd(new Date())) - Date.parse(ymd(new Date(iso)))) / DAY);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};
/** "Submitted 3 Dec · approval asked 5 Dec (6 days ago)", or just "Submitted 3 Dec (8 days ago)" when they're the same day. */
function dates(it: { submittedAt: string | null; requestedAt: string | null }) {
  const asked = it.requestedAt ?? it.submittedAt;
  if (!asked) return null;
  if (!it.submittedAt || ymd(new Date(it.submittedAt)) === ymd(new Date(asked))) return `Submitted ${dayOf(asked)} (${ago(asked)})`;
  return `Submitted ${dayOf(it.submittedAt)} · approval asked ${dayOf(asked)} (${ago(asked)})`;
}

export default async function ApprovalsPage() {
  const data = await serverApi<{ groups: ApprovalGroup[]; total: number }>("/api/approvals");
  if (!data || !("groups" in data)) return <p className="text-sm" style={muted}>Approvals are for PSG staff.</p>;
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Approvals</h1>
        <p className="text-sm mt-0.5" style={muted}>
          {data.total ? `${data.total} waiting for you, from every part of the Hub. Open one to approve it there.` : "Nothing is waiting for you to approve or sign off."}
        </p>
      </div>
      {data.groups.length > 0 && (
        <nav aria-label="Kinds" className="flex flex-wrap gap-2 text-sm">
          {data.groups.map(g => <a key={g.key} href={`#${g.key}`} className="px-3 py-1 rounded-full border text-white hover:opacity-90" style={card}>{g.title} <span className="font-bold">{g.items.length}</span></a>)}
        </nav>
      )}
      {data.groups.map(g => (
        <section key={g.key} id={g.key} aria-label={g.title} className="rounded-lg border" style={card}>
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
            <h2 className="font-semibold text-white">{g.title} <span className="ml-1 text-xs px-2 py-0.5 rounded-full bg-amber-900/50 text-amber-300">{g.items.length}</span></h2>
            <Link href={g.href} className="text-xs hover:underline" style={muted}>Open all →</Link>
          </div>
          <ul>
            {g.items.map((it, i) => (
              <li key={i} className="border-t first:border-t-0" style={{ borderColor: "var(--psg-card-border)" }}>
                <Link href={it.href} className="flex flex-col px-4 py-2.5 hover:bg-white/5">
                  <span className="text-sm text-white">{it.text}</span>
                  {(it.detail || dates(it)) && <span className="text-xs" style={muted}>{[dates(it), it.detail].filter(Boolean).join(" · ")}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
