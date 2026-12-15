// Assets stage 5 (15 Dec 2026): a workshop space's own company assets, in its branding: the tool cage
// (what's out and who has it) and every asset of the company. Scan a label on your phone to sign a tool out.
import { notFound } from "next/navigation";
import Link from "next/link";
import { spaceBySlug } from "@/lib/spaces";
import { assetViewer, assetCompanies } from "@/lib/assetsServer";
import { pageHeader, muted } from "@/lib/twsUi";
import SpaceAssets from "./SpaceAssets";

export default async function SpaceAssetsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  const [space, v] = await Promise.all([spaceBySlug(slug), assetViewer()]);
  if (!space || "error" in v) notFound();
  if (!(await assetCompanies()).some(c => c.id === space.id)) notFound();
  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-1.5">
        <div className="text-[13px]" style={muted}><Link href={`/spaces/${slug}`} style={{ color: "var(--tws-accent-ink)" }}>{space.name}</Link> › Assets</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Assets</h1>
        <span className="text-sm" style={muted}>{space.name}&apos;s own tools, machines and kit (not for hire). To sign a tool out of the cage, scan its label on your phone and press Sign out to me. Machines check your induction first.</span>
      </header>
      <div className="px-4 sm:px-10 py-6 flex flex-col gap-6 max-w-6xl">
        <SpaceAssets entityId={space.id} />
      </div>
    </>
  );
}
