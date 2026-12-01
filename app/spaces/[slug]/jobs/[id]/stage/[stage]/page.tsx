// One stage of a build (TWS stage rework, 1 Dec 2026): where the build is in it, Start / Mark as
// complete / Reopen, its notes, and the build's panels for that stage.
import { notFound } from "next/navigation";
import { normStage } from "@/lib/buildStages";
import { SpaceJobScreen } from "../../SpaceJobScreen";

export default async function StagePage({ params }: { params: Promise<{ slug: string; id: string; stage: string }> }) {
  const { slug, id, stage } = await params;
  const s = normStage(stage);
  if (!s) notFound();
  return <SpaceJobScreen slug={slug} id={id} stage={s} />;
}
