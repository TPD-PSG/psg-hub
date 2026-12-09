// Storage, stage 2 (9 Dec 2026): a client's storage quote link (no login): the quote and accepting it.
import { serverApi } from "@/lib/serverApi";
import { psgSpaceTokens } from "@/lib/spaceTheme";
import type { QuoteData } from "@/lib/storageBookingCore";
import QuoteLinkView from "./QuoteLinkView";

export const metadata = { title: "Storage quote · PSG", robots: { index: false } };

export default async function StorageQuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await serverApi<{ quote?: QuoteData; error?: string }>(`/api/storage-quote/${token}`) : null;
  return (
    <div style={{ ...psgSpaceTokens(), minHeight: "100vh", background: "var(--tws-ground)", color: "var(--tws-ink)", fontFamily: "Montserrat, system-ui, sans-serif", padding: "24px max(16px, env(safe-area-inset-left, 0px))" } as React.CSSProperties}>
      <div style={{ maxWidth: 640, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
        <span style={{ background: "#fff", padding: "4px 8px", alignSelf: "flex-start", display: "flex" }}><img src="/psg-logo.png" alt="Production Solutions Group" style={{ height: 36, width: "auto" }} /></span>
        {data?.quote ? <QuoteLinkView token={token} initial={data.quote} /> : (
          <div style={{ background: "var(--tws-card)", border: "1px solid var(--tws-line)", padding: 20 }}>
            <h1 style={{ margin: "0 0 8px", fontSize: 22 }}>This quote link isn&apos;t valid any more</h1>
            <p style={{ margin: 0, color: "var(--tws-muted)" }}>Ask us for an up-to-date quote.</p>
          </div>
        )}
      </div>
    </div>
  );
}
