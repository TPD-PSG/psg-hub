// Replacing TeamTrack, stage 1c: the private link an approved person uses to add their private details.
import CrewDetailsForm from "./CrewDetailsForm";

export const metadata = { title: "Your details · Production Solutions Group" };

export default async function CrewDetailsPage({ params }: { params: Promise<{ token: string }> }) {
  return <CrewDetailsForm token={(await params).token} />;
}
