"use client";
// Inter-company charges, one month, outside Finance (stage 4): for the named approvers.
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import IntercompanyMonth, { PairSwitch } from "@/app/finance/IntercompanyMonth";
import IntercompanyPast from "@/app/finance/IntercompanyPast";
import { goodMonth, readPartner, ukMonth, type Partner } from "@/lib/intercompanyCore";

export default function IntercompanyPage() {
  const params = useSearchParams();
  const router = useRouter();
  const [month, setMonthState] = useState(() => { const m = params.get("month"); return goodMonth(m) ? m : ukMonth(); });
  const [past, setPast] = useState(params.get("view") === "past");
  // the pair: PSG ↔ TWS, or PSG ↔ Ticketnest Ltd (Apps development stage 7)
  const [partner, setPartnerState] = useState<Partner>(() => readPartner(params.get("with")));
  const w = (p: Partner) => (p === "TWS" ? "" : `&with=${p}`);
  const setMonth = (m: string) => { setMonthState(m); setPast(false); router.replace(`/intercompany?month=${m}${w(partner)}`, { scroll: false }); };
  const showPast = () => { setPast(true); router.replace(`/intercompany?view=past${w(partner)}`, { scroll: false }); };
  const setPartner = (p: Partner) => { setPartnerState(p); router.replace(`/intercompany?${past ? "view=past" : `month=${month}`}${w(p)}`, { scroll: false }); };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-white">Inter-company charges</h1>
        <p className="text-sm" style={{ color: "var(--psg-muted)" }}>What Production Solutions Group charges The Workshop Stoke and Ticketnest Ltd, and what they charge it, each month, for one director from each company to approve.</p>
      </div>
      <div role="tablist" aria-label="Inter-company" className="inline-flex rounded-lg border p-0.5 gap-0.5" style={{ borderColor: "var(--psg-card-border)" }}>
        {([[false, "Month"], [true, "Past months"]] as const).map(([p, label]) => (
          <button key={label} type="button" role="tab" aria-selected={past === p} onClick={() => (p ? showPast() : setMonth(month))} className="px-4 py-1.5 rounded-md text-sm font-medium" style={{ backgroundColor: past === p ? "var(--psg-blue)" : "transparent", color: past === p ? "#fff" : "var(--psg-muted)" }}>{label}</button>
        ))}
      </div>
      <div><PairSwitch partner={partner} setPartner={setPartner} /></div>
      {past ? <IntercompanyPast key={partner} partner={partner} onOpen={setMonth} /> : <IntercompanyMonth key={partner} partner={partner} month={month} setMonth={setMonth} />}
    </div>
  );
}
