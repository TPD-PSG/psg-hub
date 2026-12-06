"use client";
// Marketing › Competitors, PR & bids (stage 3d, 6 Dec 2026): competitor watch (3d-1); press releases
// and the media list (3d-2) and award entries and tender packs (3d-3) join it as they're built.
import CompetitorsPanel from "./CompetitorsPanel";
import PressPanel from "./PressPanel";
import AwardsPanel from "./AwardsPanel";
import TenderPackPanel from "./TenderPackPanel";

export default function PrTab() {
  return (
    <div className="space-y-10">
      <PressPanel />
      <AwardsPanel />
      <TenderPackPanel />
      <CompetitorsPanel />
    </div>
  );
}
