// Group H&S stage 7 part 2 (12 Dec 2026): read and sign a show's H&S pack in the crew app. The API checks
// the crew member is on the pack's read list.
import PackReadView from "@/components/PackReadView";

export const metadata = { title: "H&S pack · PSG crew" };

export default async function CrewPackPage({ params }: { params: Promise<{ id: string }> }) {
  return <PackReadView packId={Number((await params).id) || 0} crew />;
}
