"use client";

import { useEffect, useRef, useState } from "react";

type Notification = {
  id: number;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  createdAt: string;
};

// Inside a company space its tokens are set and win; elsewhere these fall back to the Hub's own
const BG = "var(--tws-card, var(--psg-card-bg))";
const LINE = "var(--tws-line, var(--psg-card-border))";
const INK = "var(--tws-ink, var(--psg-text))";
const MUTED = "var(--tws-muted, var(--psg-muted))";
const ACCENT = "var(--tws-accent-ink, var(--psg-blue))";
const UNREAD = "var(--tws-tint, rgba(59,130,246,0.06))";

export default function NotificationBell() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  async function load() {
    try {
      const data = await fetch("/api/notifications").then((r) => r.json());
      if (Array.isArray(data)) setNotifications(data);
    } catch {}
  }

  // Check every 30 seconds while the tab is visible; a hidden tab waits and checks as soon as it's
  // shown again (audit round 2: every open tab used to poll all the time)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first check on mount; setState happens after the fetch resolves
    load();
    const interval = setInterval(() => { if (!document.hidden) load(); }, 30000);
    const onShow = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { clearInterval(interval); document.removeEventListener("visibilitychange", onShow); };
  }, []);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const unread = notifications.filter((n) => !n.read).length;

  async function markAllRead() {
    await fetch("/api/notifications", { method: "PUT" });
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }

  async function markRead(id: number) {
    await fetch(`/api/notifications/${id}/read`, { method: "PUT" });
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, read: true } : n));
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => { setOpen((o) => !o); if (!open && unread > 0) markAllRead(); }}
        className="relative flex items-center justify-center w-9 h-9 rounded-full transition-colors hover:bg-white/10"
        title="Notifications"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-white/75">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute top-1 right-1 w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center text-white" style={{ backgroundColor: "var(--psg-blue)" }}>
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        // Inside a company space its own colours (--tws-*) apply; elsewhere the Hub's. Text colours are set
        // here rather than inherited, so the panel reads the same on any page.
        <div className="absolute right-0 top-full mt-2 w-80 rounded-xl shadow-2xl z-50 overflow-hidden border" style={{ backgroundColor: BG, borderColor: LINE, color: INK }}>
          <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: LINE }}>
            <span className="font-semibold text-sm">Notifications</span>
            {notifications.some((n) => !n.read) && (
              <button onClick={markAllRead} className="text-xs font-medium" style={{ color: ACCENT }}>Mark all read</button>
            )}
          </div>

          <div className="overflow-y-auto max-h-72">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm" style={{ color: MUTED }}>No notifications</div>
            ) : notifications.map((n) => (
              <div key={n.id}
                className="px-4 py-3 border-b last:border-0 cursor-pointer transition-colors hover:bg-white/5"
                style={{ borderColor: LINE, backgroundColor: n.read ? "transparent" : UNREAD }}
                onClick={() => { markRead(n.id); if (n.link) { setOpen(false); window.location.href = n.link; } }}
              >
                <div className="flex items-start gap-2">
                  {!n.read && <span className="mt-1.5 w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: ACCENT }} />}
                  <div className={!n.read ? "" : "ml-4"}>
                    <div className="text-sm font-semibold" style={{ color: INK }}>{n.title}</div>
                    {n.body && <div className="text-xs mt-0.5 line-clamp-2" style={{ color: MUTED }}>{n.body}</div>}
                    <div className="text-xs mt-1" style={{ color: MUTED }}>
                      {new Date(n.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between px-4 py-2.5 border-t text-xs font-medium" style={{ borderColor: LINE }}>
            <a href="/notifications" style={{ color: ACCENT }}>See all</a>
            <a href="/notifications?tab=settings" style={{ color: MUTED }}>Settings</a>
          </div>
        </div>
      )}
    </div>
  );
}
