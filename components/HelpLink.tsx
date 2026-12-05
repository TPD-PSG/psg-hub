"use client";

// The top bar's Help button (28 Nov 2026, as in x-over): opens the guides with the page you were on,
// so the guides for that page come first. A dot shows when there's something on What's new you
// haven't seen (Dec 2026); opening What's new clears it.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CircleHelp } from "lucide-react";

export default function HelpLink({ color = "currentColor" }: { color?: string }) {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams();
  const [unseen, setUnseen] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/whats-new?unseen=1").then(r => (r.ok ? r.json() : null)).then(d => { if (live) setUnseen(d?.unseen === true); }).catch(() => {});
    const clear = () => setUnseen(false);
    window.addEventListener("whats-new-seen", clear);
    return () => { live = false; window.removeEventListener("whats-new-seen", clear); };
  }, []);
  const from = pathname.startsWith("/help") ? "" : `${pathname}${search?.size ? `?${search}` : ""}`;
  const label = unseen ? "Guides and help (something new in What's new)" : "Guides and help";
  return (
    <Link href={`/help${from ? `?from=${encodeURIComponent(from)}` : ""}`} aria-label={label} title={label}
      className="relative flex items-center justify-center w-9 h-9 opacity-80 hover:opacity-100 transition-opacity" style={{ color }}>
      <CircleHelp size={20} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" />
      {unseen && <span aria-hidden="true" data-testid="whats-new-dot" className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full" style={{ backgroundColor: "#F2C46B", boxShadow: "0 0 0 2px var(--psg-navy, #0a193d)" }} />}
    </Link>
  );
}
