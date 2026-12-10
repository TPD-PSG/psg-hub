// Group H&S stage 7 (11 Dec 2026): a Construction Phase Plan (CDM 2015) for one venue (board 11).
import Link from "next/link";
import { serverApi } from "@/lib/serverApi";
import HsHeader from "../../HsHeader";
import CppEditorView from "./CppEditorView";
import type { CppDetail } from "@/lib/hsCpp";

export const metadata = { title: "Construction Phase Plan · Health & Safety · PSG Hub" };

export default async function CppPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await serverApi<CppDetail>(`/api/hs/cpps/${Number(id) || 0}`);
  const ok = data && "cpp" in data;
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <HsHeader on="/health-safety/show-rams" company={null} companies={[]} />
      {ok ? <CppEditorView key={`${data.cpp.id}-${data.cpp.version}-${String(data.cpp.updatedAt)}`} data={JSON.parse(JSON.stringify(data))} /> : (
        <p className="text-sm" style={{ color: "var(--psg-muted)" }}>That plan isn&apos;t here. <Link href="/health-safety/show-rams" className="text-blue-300 hover:underline">Back to Show RAMS and CPPs</Link></p>
      )}
    </div>
  );
}
