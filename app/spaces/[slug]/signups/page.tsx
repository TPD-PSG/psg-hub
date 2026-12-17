// TWS Freelancer sign-ups (17 Dec 2026): the Hub's sign-ups list (from the public join links, /join-tws
// among them) inside a workshop space, showing the TWS form first. Anyone on staff sees the list;
// approving or declining stays with people who can edit the crew directory, as on Crew.
import Link from "next/link";
import { notFound } from "next/navigation";
import { spaceBySlug } from "@/lib/spaces";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import { muted, pageHeader } from "@/lib/twsUi";
import CrewSignups from "@/components/CrewSignups";

export const metadata = { title: "Freelancer sign-ups · PSG Hub" };

export default async function Signups({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  await staffPageOrMyWork(slug); // freelancers work from My work
  const space = await spaceBySlug(slug).catch(() => null);
  if (!space || space.kind === "rentals" || space.kind === "apps") notFound();
  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-2">
        <div className="text-[13px]" style={muted}><Link href={`/spaces/${slug}`} style={{ color: "var(--tws-accent-ink)" }}>{space.name}</Link> › Freelancer sign-ups</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Freelancer sign-ups</h1>
        <span className="text-sm" style={muted}>People who filled in the TWS freelancer form (and PSG&apos;s own join forms) and confirmed their email. Approving adds them to the crew directory.</span>
      </header>
      <div className="px-4 sm:px-10 pt-6 pb-10 inc-light space-signups">
        <CrewSignups open start="tws" />
      </div>
    </>
  );
}
