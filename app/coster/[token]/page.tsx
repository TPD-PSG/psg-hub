// The producer's private link to a staffing coster (no login): see it, download the PDF, and sign
// it off or ask for changes.
import { serverApi } from "@/lib/serverApi";
import CosterSignoffView, { type SignoffView } from "./CosterSignoffView";

export const metadata = { title: "Staffing costs · PSG" };

export default async function CosterSignoffPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await serverApi<SignoffView & { error?: string }>(`/api/coster-signoff/${token}`) : null;
  return <CosterSignoffView token={token} initial={view && "content" in view ? view : null} />;
}
