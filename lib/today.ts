// Today's date in the UK (10 Dec 2026), as YYYY-MM-DD. `new Date().toISOString().slice(0, 10)` gives the
// UTC date, which is yesterday from midnight to 1am in summer, in the browser and on the server alike.
// Safe in client components and on the server.
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

export function londonToday(now: Date = new Date()): string {
  return fmt.format(now);
}
