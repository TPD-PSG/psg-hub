// A crew booking's info pack (stage 7h): the same pack the website makes (lib/crewInfoPackCore.ts in the
// Hub), and its portrait A4 PDF made on the phone: the job and dates, where to go and who to ask, the
// schedule (each day, each role's call and finish, who's on it), the crew, hotels we've booked and kit.
export type InfoPack = {
  title: string; number: string | null; dates: string; company: string; companyPhone: string | null;
  where: string | null; pm: { name: string; phone: string | null } | null; chief: { name: string; phone: string | null } | null;
  wear: string | null; notes: string | null; cancelled: boolean;
  days: { date: string | null; label: string; shifts: { role: string; count: number; times: string; night: boolean; notes: string | null; kit: string | null; people: string[] }[] }[];
  crew: { name: string; role: string; days: string }[];
  hotels: { name: string; note: string | null }[];
  kit: { role: string; kit: string }[];
};

/** Who's listed in the pack and can be sent it (as the Hub). */
export const PACK_STATUSES = ["confirmed", "sheet_sent", "times_confirmed"];
export const packKey = (id: string | number) => `crew-plan-pack-${id}`;

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const lines = (v: string) => esc(v).replace(/\n/g, "<br>");
const dayWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const who = (x: { name: string; phone: string | null } | null) => (x ? `${x.name}${x.phone ? `, ${x.phone}` : ""}` : null);

/** "Shift people" as the website prints them: names, then how many are still to be confirmed. */
export const shiftWho = (s: { count: number; people: string[] }) =>
  s.people.length >= s.count ? s.people.join(", ") : [...s.people, `${s.count - s.people.length} to be confirmed`].join(", ");

export function packHtml(p: InfoPack) {
  const facts = ([["Where", p.where], ["Crew chief", who(p.chief)], ["Production manager", who(p.pm)],
    ["Office", `${p.company}${p.companyPhone ? `, ${p.companyPhone}` : ""}`], ["What to wear", p.wear]] as [string, string | null][])
    .filter((r) => r[1]).map(([k, v]) => `<tr><td class="k">${k}</td><td>${lines(v!)}</td></tr>`).join("");
  const sched = p.days.flatMap((d) => d.shifts.map((s, n) => `<tr>${n === 0 ? `<td rowspan="${d.shifts.length}" class="b">${esc(d.date ? dayWords(d.date) : "Day")}${d.label ? `<br><span class="m">${esc(d.label)}</span>` : ""}</td>` : ""}
<td>${esc(s.role)}${s.count > 1 ? ` ×${s.count}` : ""}</td><td${s.night ? ' class="b"' : ""}>${esc(s.times)}</td><td>${esc(shiftWho(s))}</td>
<td>${lines([s.notes, s.kit ? `Kit: ${s.kit}` : null].filter(Boolean).join("\n"))}</td></tr>`)).join("");
  const crew = p.crew.length ? p.crew.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.role)}</td><td>${esc(c.days)}</td></tr>`).join("") : `<tr><td colspan="3">Crew to be confirmed</td></tr>`;
  return `<html><head><meta charset="utf-8"><style>@page{size:A4 portrait;margin:14mm}body{font-family:-apple-system,Helvetica,Arial;color:#000;font-size:11px}
.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0a1941;padding-bottom:8px;margin-bottom:8px}
.brand{color:#0a1941;font-weight:800;font-size:15px}.ttl{text-align:right;color:#0a1941}.ttl h1{font-size:20px;margin:0}.ttl h2{font-size:14px;margin:4px 0}.ttl div{color:#3c3c3c}
.cx{background:#c81e1e;color:#fff;font-weight:700;text-align:center;padding:6px;margin:6px 0}
h3{color:#0a1941;font-size:14px;margin:14px 0 4px}table{width:100%;border-collapse:collapse}.facts td{padding:3px 4px 3px 0;vertical-align:top}.k{width:120px;font-weight:700;color:#0a1941}
.t th{background:#0a1941;color:#fff;text-align:left;padding:4px}.t td{border-bottom:1px solid #d8dbe3;padding:4px;vertical-align:top}.b{font-weight:700}.m{font-weight:400;color:#555}
.foot{color:#777;margin-top:14px}</style></head><body>
<div class="top"><div class="brand">${esc(p.company)}</div><div class="ttl"><h1>CREW INFO PACK</h1><h2>${esc(p.title)}</h2><div>${esc([p.number, p.dates].filter(Boolean).join("  ·  "))}</div></div></div>
${p.cancelled ? '<div class="cx">THIS JOB HAS BEEN CANCELLED</div>' : ""}
<table class="facts">${facts}</table>
${p.notes ? `<h3>Notes</h3><div>${lines(p.notes)}</div>` : ""}
<h3>Schedule</h3>${sched ? `<table class="t"><tr><th>Day</th><th>Role</th><th>Call – finish</th><th>Who</th><th>Notes</th></tr>${sched}</table>` : "<div>The schedule is to follow.</div>"}
<h3>Crew</h3><table class="t"><tr><th>Name</th><th>Role</th><th>Days</th></tr>${crew}</table>
${p.hotels.length ? `<h3>Hotels we've booked</h3><table class="t"><tr><th>Name</th><th>Hotel</th></tr>${p.hotels.map((h) => `<tr><td>${esc(h.name)}</td><td>${esc(h.note ?? "Details to follow")}</td></tr>`).join("")}</table>` : ""}
${p.kit.length ? `<h3>Kit to bring</h3><table class="t"><tr><th>Role</th><th>Kit</th></tr>${p.kit.map((k) => `<tr><td>${esc(k.role)}</td><td>${lines(k.kit)}</td></tr>`).join("")}</table>` : ""}
<div class="foot">${esc(p.company)}</div></body></html>`;
}
