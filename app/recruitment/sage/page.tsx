// Move from Sage Recruitment (build plan stage 6, board 9, 10 Dec 2026): admins check what's in Sage,
// choose each job's company, then move open jobs and the talent pool across once.
import RecHeader from "../RecHeader";
import SageView from "./SageView";

export const metadata = { title: "Move from Sage · Recruitment · PSG Hub" };

export default function RecSagePage() {
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <RecHeader on="/recruitment/boards" company={null} companies={[]} filter={false} />
      <SageView />
    </div>
  );
}
