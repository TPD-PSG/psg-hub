// Crew app (stage 3a, 7 Dec 2026): the frame round every crew app page. Phone-sized, the PSG logo at
// the top and the bottom bar (Shifts, Me; Earnings and Expenses come in stage 3c).
// Phone apps stage 10 (11 Dec 2026): from the warning date it says "Use the app" with the store
// buttons; from the switch-off date it shows only that (Hub Settings → Phone app switch-over).
import type { Metadata } from "next";
import { auth } from "@/auth";
import { appsForUser } from "@/lib/appAuth";
import { crewAppNow } from "@/lib/appSwitchover";
import type { AppName } from "@/lib/appSwitchoverCore";
import CrewAppShell from "./CrewAppShell";

export const metadata: Metadata = { title: "PSG crew", appleWebApp: { capable: true, title: "PSG crew", statusBarStyle: "default" } };

export default async function CrewAppLayout({ children }: { children: React.ReactNode }) {
  const now = await crewAppNow();
  let apps: AppName[] = ["psg"];
  if (now.mode !== "on") {
    const id = Number((await auth())?.user?.id);
    const may = Number.isInteger(id) && id > 0 ? await appsForUser(id) : [];
    if (may.length) apps = may;
  }
  return <CrewAppShell switchover={now.mode === "on" ? null : { mode: now.mode, offFrom: now.dates.offFrom, apps, links: now.links }}>{children}</CrewAppShell>;
}
