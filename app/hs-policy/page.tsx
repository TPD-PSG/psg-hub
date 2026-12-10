// Group H&S stage 2 (10 Dec 2026): the Health and Safety Policy for crew and freelancers, no login.
// /hs-policy is the version in force; /hs-policy?v=<token> a particular one.
import { publicPolicy } from "@/lib/hsPolicyPublic";
import PolicyText from "@/app/health-safety/policy/PolicyText";

export const metadata = { title: "Health and Safety Policy · Production Solutions Group" };
export const dynamic = "force-dynamic";

export default async function PublicPolicyPage({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const { v } = await searchParams;
  const p = await publicPolicy(v && /^[A-Za-z0-9_-]{16,64}$/.test(v) ? v : null);
  return (
    <main style={{ minHeight: "100vh", background: "#f4f5f7", color: "#1a1d21", fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", padding: "24px 16px" }}>
      <div style={{ background: "#fff", border: "1px solid #dfe2e7", borderRadius: 12, padding: 24, maxWidth: 760, margin: "0 auto" }}>
        <p style={{ margin: 0, fontSize: 12, letterSpacing: "0.12em", textTransform: "uppercase", color: "#5f626a" }}>Production Solutions Group</p>
        {!p ? <h1 style={{ fontSize: 22 }}>The policy hasn&apos;t been published here yet</h1> : <PolicyText policy={p} light />}
      </div>
    </main>
  );
}
