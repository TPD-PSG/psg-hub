"use client";
// Inter-company charges, one month, outside Finance (stage 4): for the named approvers.
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import IntercompanyMonth from "@/app/finance/IntercompanyMonth";
import { goodMonth, ukMonth } from "@/lib/intercompanyCore";

export default function IntercompanyPage() {
  const params = useSearchParams();
  const router = useRouter();
  const [month, setMonthState] = useState(() => { const m = params.get("month"); return goodMonth(m) ? m : ukMonth(); });
  const setMonth = (m: string) => { setMonthState(m); router.replace(`/intercompany?month=${m}`, { scroll: false }); };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-white">Inter-company charges</h1>
        <p className="text-sm" style={{ color: "var(--psg-muted)" }}>What Production Solutions Group and The Workshop Stoke charge each other this month, for one director from each company to approve.</p>
      </div>
      <IntercompanyMonth month={month} setMonth={setMonth} />
    </div>
  );
}
