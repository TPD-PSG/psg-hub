// A workshop's staff profiles (TWS stage rework step 2)
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import type { SpaceTheme } from "@/lib/spaces";
import type { StaffProfileRow } from "@/components/staff/StaffForm";
import StaffPage from "./StaffPage";

export default async function Staff({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  await staffPageOrMyWork(slug); // freelancers work from My work
  const data = await serverApi<{ space: SpaceTheme; canSeeRates: boolean; profiles: StaffProfileRow[]; error?: string }>(`/api/spaces/${slug}/staff`);
  if (!data || !("profiles" in data)) notFound();
  return <StaffPage space={data.space} canSeeRates={data.canSeeRates} initial={data.profiles} />;
}
