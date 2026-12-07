// Crewing in the Rentals & Crew space (7 Dec 2026): the Hub's crewing pages shown inside the space, so
// clicking about never drops out of it. They keep the Hub's own colours in a panel within the space's
// frame, and their links point to the space's copies (components/CrewBase).
import { notFound } from "next/navigation";
import { spaceBySlug } from "@/lib/spaces";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import { CrewBaseProvider } from "@/components/CrewBase";

/** Staff only, rentals spaces only; returns the space's base address. */
export async function crewSpaceBase(slug: string) {
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  await staffPageOrMyWork(slug);
  const space = await spaceBySlug(slug).catch(() => null);
  if (!space || space.kind !== "rentals") notFound();
  return `/spaces/${slug}`;
}

export default function SpaceCrewFrame({ base, children }: { base: string; children: React.ReactNode }) {
  return (
    <CrewBaseProvider base={base}>
      <div className="px-3 sm:px-6 py-4 sm:py-6">
        <div className="rounded-lg p-3 sm:p-6 min-w-0" style={{ backgroundColor: "var(--psg-dark-bg)", color: "var(--psg-text, #fff)" }}>{children}</div>
      </div>
    </CrewBaseProvider>
  );
}
