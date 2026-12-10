// Group H&S stage 7 (11 Dec 2026): one method statement in a show's H&S pack (board 12).
import Link from "next/link";
import { serverApi } from "@/lib/serverApi";
import HsHeader from "../../HsHeader";
import MsEditorView from "./MsEditorView";
import type { MsDetail } from "@/lib/hsShowMs";

export const metadata = { title: "Method statement · Health & Safety · PSG Hub" };

export default async function MethodStatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await serverApi<MsDetail>(`/api/hs/method-statements/${Number(id) || 0}`);
  const ok = data && "ms" in data;
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <HsHeader on="/health-safety/show-rams" company={null} companies={[]} />
      {ok ? <MsEditorView data={JSON.parse(JSON.stringify(data))} /> : (
        <p className="text-sm" style={{ color: "var(--psg-muted)" }}>That method statement isn&apos;t here. <Link href="/health-safety/show-rams" className="text-blue-300 hover:underline">Back to Show RAMS and CPPs</Link></p>
      )}
    </div>
  );
}
