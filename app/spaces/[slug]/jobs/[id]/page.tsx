// A build's page inside its company's space: the overview, with every panel (each stage has its
// own page too, under stage/[stage]).
import { SpaceJobScreen } from "./SpaceJobScreen";

export default async function SpaceJobPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  return <SpaceJobScreen slug={slug} id={id} />;
}
