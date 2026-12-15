"use client";
// Finance › Inter-company (11 Dec 2026): charges between PSG and TWS. The month (stage 2), past months
// (stage 6) and the rules (stage 1); see docs/INTERCOMPANY_PLAN.md.
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import IntercompanyRules from "./IntercompanyRules";
import IntercompanyMonth, { PairSwitch } from "./IntercompanyMonth";
import IntercompanyPast from "./IntercompanyPast";
import { goodMonth, readPartner, ukMonth, type Partner } from "@/lib/intercompanyCore";

type View = "month" | "past" | "rules";

export default function IntercompanyTab() {
  const params = useSearchParams();
  const router = useRouter();
  const [view, setViewState] = useState<View>(params.get("view") === "rules" ? "rules" : params.get("view") === "past" ? "past" : "month");
  const [month, setMonthState] = useState(() => { const m = params.get("month"); return goodMonth(m) ? m : ukMonth(); });
  // the pair: PSG ↔ TWS, or PSG ↔ Ticketnest Ltd (Apps development stage 7)
  const [partner, setPartnerState] = useState<Partner>(() => readPartner(params.get("with")));
  // keep the address in step, so a link or a refresh opens the same place
  const go = (v: View, m: string, p: Partner = partner) => {
    const q = new URLSearchParams({ tab: "intercompany", ...(v !== "month" ? { view: v } : {}), ...(v === "month" && m !== ukMonth() ? { month: m } : {}), ...(p !== "TWS" && v !== "rules" ? { with: p } : {}) });
    router.replace(`/finance?${q}`, { scroll: false });
  };
  const setPartner = (p: Partner) => { setPartnerState(p); go(view, month, p); };
  const setView = (v: View) => { setViewState(v); go(v, month); };
  const setMonth = (m: string) => { setMonthState(m); go(view, m); };
  const tabs: { key: View; label: string }[] = [{ key: "month", label: "Month" }, { key: "past", label: "Past months" }, { key: "rules", label: "Rules" }];
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Inter-company" className="inline-flex rounded-lg border p-0.5 gap-0.5" style={{ borderColor: "var(--psg-card-border)" }}>
        {tabs.map(t => (
          <button key={t.key} type="button" role="tab" aria-selected={view === t.key} onClick={() => setView(t.key)} className="px-4 py-1.5 rounded-md text-sm font-medium" style={{ backgroundColor: view === t.key ? "var(--psg-blue)" : "transparent", color: view === t.key ? "#fff" : "var(--psg-muted)" }}>{t.label}</button>
        ))}
      </div>
      {view !== "rules" && <div><PairSwitch partner={partner} setPartner={setPartner} /></div>}
      {view === "rules" ? <IntercompanyRules />
        : view === "past" ? <IntercompanyPast key={partner} partner={partner} onOpen={m => { setMonthState(m); setViewState("month"); go("month", m); }} />
        : <IntercompanyMonth key={partner} partner={partner} month={month} setMonth={setMonth} onRules={() => setView("rules")} />}
    </div>
  );
}
