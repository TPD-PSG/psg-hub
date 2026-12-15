// Assets stage 9 (15 Dec 2026): the yearly stock check and the insurance list, the plain rules.
export class CountInputError extends Error {}

export const NO_PLACE = "No location set";
export const WITH_PEOPLE = "With people";
export const OUT_ON_SHOWS = "Out on shows";

/** Same place, ignoring case and spaces. */
export const samePlace = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/** Where the Hub expects to find it on the round. */
export function expectedGroup(a: { location: string | null; holder: string | null; outOn: string | null }) {
  if (a.outOn) return OUT_ON_SHOWS;
  if (a.holder) return WITH_PEOPLE;
  return a.location?.trim() || NO_PLACE;
}

/** The March reminder: in March (London), before the March year end, when no check has been started since 1 February. */
export function countReminderDue(today: string, lastStarted: Date | string | null | undefined) {
  if (today.slice(5, 7) !== "03") return false;
  return !lastStarted || new Date(lastStarted).toISOString().slice(0, 10) < `${today.slice(0, 4)}-02-01`;
}

/** What closing a check finds: missing = not scanned and not with a person or out on a show. */
export function countResult(expected: { id: number; group: string }[], scanned: { assetId: number; wasLocation: string | null }[]) {
  const seen = new Set(scanned.map(s => s.assetId));
  const notSeen = expected.filter(e => !seen.has(e.id));
  return {
    expected: expected.length,
    found: expected.filter(e => seen.has(e.id)).length,
    wrongPlace: scanned.filter(s => s.wasLocation).length,
    missing: notSeen.filter(e => e.group !== WITH_PEOPLE && e.group !== OUT_ON_SHOWS).map(e => e.id),
    notSeenHeld: notSeen.filter(e => e.group === WITH_PEOPLE || e.group === OUT_ON_SHOWS).map(e => e.id),
  };
}
export type CountResult = ReturnType<typeof countResult>;

export const INSURANCE_COLUMNS = [
  { key: "number", label: "Asset no." }, { key: "company", label: "Company" }, { key: "type", label: "Type" }, { key: "name", label: "Item" },
  { key: "makeModel", label: "Make and model" }, { key: "serial", label: "Serial" }, { key: "location", label: "Where" }, { key: "replacementValue", label: "Replacement value (£)" },
] as const;
