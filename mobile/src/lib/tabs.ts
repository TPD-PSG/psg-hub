import type { Feather } from "@expo/vector-icons";
import { APP } from "./variant";
import type { Me } from "./types";

// Which tabs someone sees (the mockups): PSG crew and freelancers, PSG office staff and PMs, and
// everyone in TWS Hub. The Hub still checks every request; this only decides what's on screen.
export type TabKey = "today" | "shifts" | "earnings" | "expenses" | "me" | "shows" | "crew" | "approve" | "more" | "work" | "builds" | "scan";
export type TabDef = { key: TabKey; title: string; icon: keyof typeof Feather.glyphMap };

export const ALL_TABS: TabDef[] = [
  { key: "today", title: "Today", icon: "home" },
  { key: "shifts", title: "Shifts", icon: "calendar" },
  { key: "earnings", title: "Earnings", icon: "trending-up" },
  { key: "expenses", title: "Expenses", icon: "file-text" },
  { key: "work", title: "My work", icon: "tool" },
  { key: "shows", title: "Shows", icon: "film" },
  { key: "crew", title: "Crew", icon: "users" },
  { key: "builds", title: "Builds", icon: "layers" },
  { key: "approve", title: "Approve", icon: "check-square" },
  { key: "scan", title: "Scan", icon: "maximize" },
  { key: "me", title: "Me", icon: "user" },
  { key: "more", title: "More", icon: "grid" },
];

export const isCrewLogin = (me: Me) => me.role === "crew" || me.role === "freelancer";

export function tabsFor(me: Me): TabKey[] {
  if (APP === "tws") return ["today", "work", "builds", "scan", "more"];
  if (isCrewLogin(me)) return ["today", "shifts", "earnings", "expenses", "me"];
  return ["today", "shows", "crew", "approve", "more"];
}
