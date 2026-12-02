// A build's Recap tab: the end of build recap (problems, what worked well, lessons for next time).
import { SpaceJobScreen } from "../SpaceJobScreen";

export default async function RecapPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  return <SpaceJobScreen slug={slug} id={id} recap />;
}
