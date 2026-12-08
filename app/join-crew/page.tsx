// Replacing TeamTrack, stage 1c (7 Dec 2026): the public link crew use to ask to join.
// Freelancers have their own form at /join-freelancers (8 Dec 2026).
import JoinCrewForm from "./JoinCrewForm";

export const metadata = { title: "Join our crew · Production Solutions Group" };

export default function JoinCrewPage() {
  return <JoinCrewForm kind="crew" />;
}
