// 8 Dec 2026: the public link freelancers (who invoice us) use to ask to join. Crew use /join-crew.
// Same form and the same Sign-ups list on the Crew page; this one is fixed to freelancer.
import JoinCrewForm from "../join-crew/JoinCrewForm";

export const metadata = { title: "Join our freelancer list · Production Solutions Group" };

export default function JoinFreelancersPage() {
  return <JoinCrewForm kind="freelancer" />;
}
