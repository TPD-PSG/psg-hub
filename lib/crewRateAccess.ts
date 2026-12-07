// Server side of crew rates for the Rentals spaces. Since 7 Dec 2026 there's one crew rate card for
// pay and client charge (Rates and IR35, lib/crewPayCard.ts): every space reads its positions from
// there, shaped as the hire quotes, crew jobs and client rate card expect. The old per-space CrewRate
// rows were copied onto the card (migration 20261228250000_pay_card_charges) and aren't read any more.
import { rentalRate, type CardRate } from "@/lib/crewPayCardCore";
import { rateCard } from "@/lib/crewPayCard";

export type SpaceCrewRate = ReturnType<typeof rentalRate>;

/** The crew rates a space uses (the one card, in card order). The space no longer matters. */
export async function crewRatesFor(_entityId?: number, _withArchived = true): Promise<SpaceCrewRate[]> {
  return (await rateCard()).map(r => rentalRate(r as CardRate & { id: number; sortOrder: number }));
}

export const RATES_MOVED = "Crew rates are on the one crew rate card now: change them on Rates and IR35";
