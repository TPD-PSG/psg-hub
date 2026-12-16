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
      {/* thin margins: the page inside brings its own padding (16 Dec 2026, Toby: crew bookings fill the window) */}
      <div className="px-2 sm:px-3 py-3">
        <div className="rounded-lg p-1 sm:p-2 min-w-0" style={{ backgroundColor: "var(--psg-dark-bg)", color: "var(--psg-text, #fff)" }}>{children}</div>
      </div>
    </CrewBaseProvider>
  );
}
