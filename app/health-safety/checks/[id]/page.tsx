// Group H&S stage 5: one site check, its history, and logging it (works on a phone: ?log=1 opens the form).
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import HsHeader from "../../HsHeader";
import CheckView from "./CheckView";
import type { CheckDetail } from "@/lib/hsChecks";

export const metadata = { title: "Check · Health & Safety · PSG Hub" };

export default async function CheckRoute({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ log?: string }> }) {
  const { id } = await params;
  const { log } = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const data = await serverApi<CheckDetail>(`/api/hs/checks/${id}`);
  if (!data || !("check" in data)) notFound();
  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <HsHeader on="/health-safety/checks" company={null} companies={[]} />
      <CheckView data={data} startLogging={log === "1"} />
    </div>
  );
}
