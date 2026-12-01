// The workshop's samples library (TWS stage rework step 3)
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import SamplesLibrary, { type LibraryData } from "./SamplesLibrary";

export default async function Samples({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tag?: string; q?: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  await staffPageOrMyWork(slug);
  const sp = await searchParams;
  const qs = new URLSearchParams({ ...(sp.tag ? { tag: sp.tag } : {}), ...(sp.q ? { q: sp.q } : {}) }).toString();
  const data = await serverApi<LibraryData & { error?: string }>(`/api/spaces/${slug}/samples${qs ? `?${qs}` : ""}`);
  if (!data || !("images" in data)) notFound();
  return <SamplesLibrary initial={data} tag={sp.tag ?? ""} q={sp.q ?? ""} />;
}
