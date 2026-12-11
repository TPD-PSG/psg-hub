// Group H&S (11 Dec 2026): one method statement in the library, to tick and copy into shows.
import Link from "next/link";
import { serverApi } from "@/lib/serverApi";
import HsHeader from "../../../HsHeader";
import MsLibraryView from "./MsLibraryView";
import type { MsLibraryDetail } from "@/lib/hsMsLibrary";

export const metadata = { title: "Library method statement · Health & Safety · PSG Hub" };

export default async function MsLibraryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await serverApi<MsLibraryDetail>(`/api/hs/ms-library/${Number(id) || 0}`);
  const ok = data && "ms" in data;
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <HsHeader on="/health-safety/show-rams" company={null} companies={[]} />
      {ok ? <MsLibraryView data={JSON.parse(JSON.stringify(data))} /> : (
        <p className="text-sm" style={{ color: "var(--psg-muted)" }}>That library method statement isn&apos;t here. <Link href="/health-safety/show-rams" className="text-blue-300 hover:underline">Back to Show RAMS and CPPs</Link></p>
      )}
    </div>
  );
}
