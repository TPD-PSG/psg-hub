"use client";

// Apps development stage 4 (15 Dec 2026): a PSG Hub notice (e.g. "emergency fixes only, 4–17 Jan") as a band on
// every kind of Hub Home and on the help pages, while it runs. Set up in PSG Apps › Dev schedule.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { noticePage, rangeText, type NoticeView } from "@/lib/devAppsCore";

export default function HubNoticeBand({ notice }: { notice: NoticeView | null }) {
  const path = usePathname() ?? "";
  if (!notice || !noticePage(path)) return null;
  return (
    <div role="status" aria-label="PSG Hub notice" className="px-4 sm:px-6 py-2.5 text-sm flex flex-wrap items-start gap-x-3 gap-y-1 border-b"
      style={{ background: "#2A2410", color: "#F7E3B5", borderColor: "#5C4A1A" }}>
      <AlertTriangle size={16} aria-hidden className="mt-0.5 shrink-0" style={{ color: "#F2C46B" }} />
      <div className="flex-1 min-w-0">
        <strong style={{ color: "#FFE9B8" }}>{notice.title}</strong>
        <span> · {rangeText(notice.startsOn, notice.endsOn)}.</span>
        {notice.reason && <span> {notice.reason}</span>}
        {notice.emergencies.length > 0 && <span className="block sm:inline"> Still an emergency: {notice.emergencies.join(", ").toLowerCase()}.</span>}
      </div>
      <Link href="/helpdesk" className="font-bold whitespace-nowrap no-underline hover:underline" style={{ color: "#F2C46B" }}>Report a problem →</Link>
    </div>
  );
}
