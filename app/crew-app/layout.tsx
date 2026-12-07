// Crew app (stage 3a, 7 Dec 2026): the frame round every crew app page. Phone-sized, the PSG logo at
// the top and the bottom bar (Shifts, Me; Earnings and Expenses come in stage 3c).
import type { Metadata } from "next";
import CrewAppShell from "./CrewAppShell";

export const metadata: Metadata = { title: "PSG crew", appleWebApp: { capable: true, title: "PSG crew", statusBarStyle: "default" } };

export default function CrewAppLayout({ children }: { children: React.ReactNode }) {
  return <CrewAppShell>{children}</CrewAppShell>;
}
