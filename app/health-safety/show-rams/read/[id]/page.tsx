// Group H&S stage 7 part 2 (12 Dec 2026): read and sign a show's H&S pack (from My H&S). The API checks
// the signed-in person is on the pack's read list.
import HsHeader from "../../../HsHeader";
import PackReadView from "@/components/PackReadView";

export const metadata = { title: "Read and sign · Show H&S pack · PSG Hub" };

export default async function PackReadPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id) || 0;
  return (
    <div className="max-w-xl mx-auto space-y-5">
      <HsHeader on="/health-safety/me" company={null} companies={[]} />
      <PackReadView packId={id} />
    </div>
  );
}
