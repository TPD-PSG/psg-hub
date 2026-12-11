// Import rental kit from Flex's Inventory Count PDF (11 Dec 2026)
import { rentalsData } from "../../rentalsPage";
import FlexImport from "./FlexImport";

export default async function FlexImportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await rentalsData(slug);
  return <FlexImport space={data.space} />;
}
