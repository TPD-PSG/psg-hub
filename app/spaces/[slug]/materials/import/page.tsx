// Import from Flex (8 Dec 2026): bring a workshop's materials in from Flex's inventory export
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import type { SpaceTheme } from "@/lib/spaces";
import FlexImport from "./FlexImport";

export const metadata = { title: "Import from Flex · PSG Hub" };

export default async function FlexImportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  await staffPageOrMyWork(slug);
  const data = await serverApi<{ space: SpaceTheme; canImport?: boolean }>(`/api/spaces/${slug}/materials`);
  if (!data || !("space" in data)) notFound();
  return <FlexImport space={data.space} canImport={!!data.canImport} />;
}
