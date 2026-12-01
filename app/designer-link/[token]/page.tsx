// A designer's private link to a build's designer portal (no login), in the workshop's colours.
import { serverApi } from "@/lib/serverApi";
import { spaceTokens } from "@/lib/spaceTheme";
import DesignerPortal, { type PortalData } from "@/components/designer/DesignerPortal";

export const metadata = { title: "Designer portal" };

export default async function DesignerLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = /^[\w-]{20,64}$/.test(token) ? await serverApi<PortalData & { error?: string }>(`/api/designer-link/${token}`) : null;
  const ok = data && "job" in data;
  return (
    <div className="min-h-screen" style={{ ...spaceTokens(ok ? data.workshop?.color ?? null : null), background: "var(--tws-ground)", color: "var(--tws-ink)", fontFamily: "var(--tws-font), system-ui, sans-serif" } as React.CSSProperties}>
      <header className="h-16 flex items-center gap-3 px-4 sm:px-6" style={{ background: "var(--tws-night)", borderBottom: "4px solid var(--tws-accent)" }}>
        {ok && data.workshop?.logoUrl
          // eslint-disable-next-line @next/next/no-img-element -- served by the Hub for this link
          ? <span className="flex px-2 py-1" style={{ background: "var(--tws-ground)" }}><img src={data.workshop.logoUrl} alt={data.workshop.name} className="h-9 w-auto max-w-[110px] object-contain" /></span>
          : <span className="px-2 py-1 font-extrabold text-sm" style={{ background: "var(--tws-accent)", color: "var(--tws-ink)" }}>{ok ? data.workshop?.name ?? "Designer portal" : "Designer portal"}</span>}
      </header>
      {ok ? <DesignerPortal initial={data} answerBase={`/api/designer-link/${token}/samples`} /> : (
        <div className="px-4 sm:px-10 py-10"><div className="max-w-xl p-6" style={{ background: "var(--tws-card)", border: "1px solid var(--tws-line)" }}>
          <h1 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 800 }}>This link doesn&apos;t work any more</h1>
          <p className="text-sm m-0" style={{ color: "var(--tws-muted)" }}>Ask the workshop for a new link to your designer portal.</p>
        </div></div>
      )}
    </div>
  );
}
