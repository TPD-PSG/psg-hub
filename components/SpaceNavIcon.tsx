// Small line icons for a workshop space's menu (TWS menu regroup, 17 Dec 2026). Keyed by the page's
// last path part (board, jobs, quotes…); a page with no icon of its own gets none.
const PATHS: Record<string, string> = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  "my-work": "M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11",
  board: "M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z",
  jobs: "M9 3h6v3H9zM7 5H5v16h14V5h-2M8 11h8M8 15h5",
  quotes: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6",
  planner: "M4 6h9M7 12h10M10 18h10",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  "workshop-crew": "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 3-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6M18 15c2 .5 3 2.5 3 5",
  tablet: "M6 3h12v18H6zM11 18h2",
  materials: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  assets: "M14 6a4 4 0 0 0 5 5l-8 8a2 2 0 0 1-3-3z",
  samples: "M4 4h7v16H4zM11 8l6-3 3 6-9 5",
  safety: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z",
  storage: "M3 10l9-6 9 6v10H3zM7 20v-6h10v6",
  aftercare: "M3 6h11v10H3zM14 10h4l3 3v3h-7",
  lessons: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5",
  staff: "M3 6h18v12H3zM8 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 16c1-2 5-2 6 0M14 10h4M14 14h4",
  signups: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 3-5 6-5 1.5 0 2.8.4 3.9 1M17 14v6M14 17h6",
  "tws-invoices": "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3",
  noticeboard: "M4 4h16v12H4zM8 20h8M12 16v4",
  fun: "M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.6 6.7 19.4l1.2-6L3.4 9.3l6-.7z",
  roadmap: "M5 21V4M5 4h11l-2 4 2 4H5",
  tasks: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  help: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5",
  helpdesk: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01",
};

export default function SpaceNavIcon({ name, color }: { name: string; color: string }) {
  const d = PATHS[name];
  if (!d) return null;
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d={d} />
    </svg>
  );
}
