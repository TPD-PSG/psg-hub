// Dates the British way: "Wed 9 Dec", "14:32".
const pad = (n: number) => String(n).padStart(2, "0");
export const dayLabel = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
export const timeLabel = (d: Date | string) => { const x = new Date(d); return `${pad(x.getHours())}:${pad(x.getMinutes())}`; };
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromIso = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const dayRange = (a: string, b: string) => (a === b ? dayLabel(fromIso(a)) : `${dayLabel(fromIso(a))} to ${dayLabel(fromIso(b))}`);

/** "09:12" today, "Yesterday", "Mon", or "3 Dec". */
export function whenLabel(iso: string) {
  const d = new Date(iso), now = new Date();
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (days <= 0) return timeLabel(d);
  if (days === 1) return "Yesterday";
  if (days < 7) return d.toLocaleDateString("en-GB", { weekday: "short" });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export const savedLabel = (iso: string) => `Saved ${whenLabel(iso)}${new Date(iso).toDateString() === new Date().toDateString() ? "" : ` ${timeLabel(iso)}`}`;
