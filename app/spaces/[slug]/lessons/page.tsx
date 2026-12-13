// The workshop's Lessons library: every build's end of build recap, searchable (staff only).
import { notFound } from "next/navigation";
import { spaceBySlug } from "@/lib/spaces";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import LessonsLibrary from "./LessonsLibrary";

export default async function Lessons({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  await staffPageOrMyWork(slug);
  const space = await spaceBySlug(slug).catch(() => null);
  if (!space || space.kind === "rentals" || space.kind === "apps") notFound();
  return <LessonsLibrary slug={slug} />;
}
