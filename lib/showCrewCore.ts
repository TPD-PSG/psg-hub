// Phone apps stage 4 (9 Dec 2026): freelancers on a show. Pure rules, shared by the Hub and the tests.

/** Access ends this many days after the get-out (Toby, 9 Dec). */
export const ACCESS_DAYS_AFTER = 7;

export const ACCESS_STATUS = ["asked", "given", "denied", "removed"] as const;
export type AccessStatus = (typeof ACCESS_STATUS)[number];
export const isAccessStatus = (s: unknown): s is AccessStatus => typeof s === "string" && (ACCESS_STATUS as readonly string[]).includes(s);
export const ACCESS_LABEL: Record<AccessStatus, string> = { asked: "Waiting for you", given: "Can see it", denied: "Not this time", removed: "Taken away" };

const day = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);

/** The show's get-out: the latest of its end date and its tour stops' end dates. Null when none is set. */
export function getOutOf(p: { endDate: Date | string | null; tourStops?: { endDate: Date | string | null }[] }): string | null {
  const all = [day(p.endDate), ...(p.tourStops ?? []).map(s => day(s.endDate))].filter((x): x is string => !!x).sort();
  return all.length ? all[all.length - 1] : null;
}

/** The last day they can see the show: a week after the get-out. Null while the show has no end date. */
export function accessEndsOn(getOut: string | null): string | null {
  return getOut ? addDays(getOut, ACCESS_DAYS_AFTER) : null;
}

/** Can they see it today? Given, and not past the end. */
export function accessOpen(status: string, endsOn: string | null, today: string): boolean {
  return status === "given" && (!endsOn || today <= endsOn);
}

/** Which tour stop matters today: the one on now, else the next one, else the last. */
export function stopNow<T extends { loadInDate?: Date | string | null; startDate: Date | string | null; endDate: Date | string | null }>(stops: T[], today: string): T | null {
  if (!stops.length) return null;
  const from = (s: T) => day(s.loadInDate ?? null) ?? day(s.startDate) ?? "0000-00-00";
  const to = (s: T) => day(s.endDate) ?? from(s);
  const sorted = [...stops].sort((a, b) => from(a).localeCompare(from(b)));
  return sorted.find(s => from(s) <= today && today <= to(s)) ?? sorted.find(s => from(s) > today) ?? sorted[sorted.length - 1];
}

/** "9.5 m" from millimetres. */
export const metres = (mm: number | null | undefined) => (mm == null ? null : `${Math.round(mm / 10) / 100} m`);

/** A signature from the app or the QR form: a drawn picture, not too big. */
export function readSignature(raw: unknown): string | null {
  return typeof raw === "string" && /^data:image\/(png|svg\+xml)[;,]/.test(raw) && raw.length <= 500_000 ? raw : null;
}
