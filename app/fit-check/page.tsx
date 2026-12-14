// Quick venue fit check (14 Dec 2026): pick a show and a venue and see straight away whether it
// fits, e.g. in front of a producer about to book. Uses the same check as the Tour tab; saves nothing.
import FitCheckView from "./FitCheckView";

export const metadata = { title: "Fit check · PSG Hub" };

export default function FitCheckPage() {
  return <FitCheckView />;
}
