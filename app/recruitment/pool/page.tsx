// Talent pool (build plan stage 6, 10 Dec 2026): everyone who agreed to "any job", when their details
// will be deleted, and the two things to do: put them forward for an open job, or ask to keep them longer.
import RecHeader from "../RecHeader";
import PoolView from "./PoolView";

export const metadata = { title: "Talent pool · Recruitment · PSG Hub" };

export default function RecPoolPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <RecHeader on="/recruitment/pool" company={null} companies={[]} filter={false} />
      <PoolView />
    </div>
  );
}
