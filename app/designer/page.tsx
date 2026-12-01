// A designer's portal with their Hub login: every build they're the designer on, one at a time.
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { serverApi } from "@/lib/serverApi";
import { spaceTokens } from "@/lib/spaceTheme";
import ClientShell from "@/app/my-builds/ClientShell";
import DesignerPortal, { type PortalData } from "@/components/designer/DesignerPortal";

export const metadata = { title: "Designer portal" };
type Build = { id: number; number: string; title: string; as: string; waiting: number };

export default async function DesignerPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  if (!(await auth())) redirect("/login?callbackUrl=/designer");
  const list = await serverApi<{ builds: Build[] }>("/api/designer");
  const builds = list?.builds ?? [];
  const want = Number((await searchParams).job);
  const pickId = builds.some(b => b.id === want) ? want : builds.length === 1 ? builds[0].id : null;
  const data = pickId ? await serverApi<PortalData & { error?: string }>(`/api/designer/jobs/${pickId}`) : null;
  return (
    <div style={{ ...spaceTokens(data && "job" in data ? data.workshop?.color ?? null : null), fontFamily: "var(--tws-font), system-ui, sans-serif" } as React.CSSProperties}>
      <ClientShell brand={null} company={null} home="/designer">
        {builds.length > 1 && (
          <nav aria-label="Your builds" className="px-4 sm:px-10 pt-6 flex gap-2 flex-wrap">
            {builds.map(b => (
              <Link key={b.id} href={`/designer?job=${b.id}`} aria-current={b.id === pickId ? "page" : undefined} className="px-3 py-2 text-sm font-bold no-underline"
                style={b.id === pickId ? { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" } : { border: "1px solid var(--tws-line)", color: "var(--tws-ink)" }}>
                {b.title}{b.waiting ? ` · ${b.waiting} to look at` : ""}
              </Link>
            ))}
          </nav>
        )}
        {data && "job" in data ? <DesignerPortal key={data.job.id} initial={data} answerBase={`/api/designer/jobs/${data.job.id}/samples`} /> : (
          <div className="px-4 sm:px-10 py-10"><div className="max-w-xl p-6" style={{ background: "var(--tws-card)", border: "1px solid var(--tws-line)" }}>
            <h1 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 800 }}>Designer portal</h1>
            <p className="text-sm m-0" style={{ color: "var(--tws-muted)" }}>{builds.length ? "Pick a build above." : "You're not the designer on any builds yet. When the workshop adds you to a build with this email, it shows here."}</p>
          </div></div>
        )}
      </ClientShell>
    </div>
  );
}
