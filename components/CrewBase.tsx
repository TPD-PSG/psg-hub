"use client";

// Crewing in the Rentals & Crew space (7 Dec 2026): the crewing pages are shown both in the main Hub
// and inside the space. Inside, this gives them the space's address, and useCrewHref turns their links
// into in-space ones (lib/crewAppCore spaceCrewHref). In the main Hub there's no provider: links stay.
import { createContext, useContext } from "react";
import { spaceCrewHref } from "@/lib/crewAppCore";

const CrewBase = createContext<string | null>(null);

export function CrewBaseProvider({ base, children }: { base: string; children: React.ReactNode }) {
  return <CrewBase.Provider value={base}>{children}</CrewBase.Provider>;
}

/** h("/crew/bookings/5") → "/spaces/<slug>/crew/bookings/5" inside the space, unchanged outside it. */
export function useCrewHref() {
  const base = useContext(CrewBase);
  return (href: string) => spaceCrewHref(base, href);
}
