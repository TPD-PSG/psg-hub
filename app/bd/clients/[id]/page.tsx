// A client's page moved to /clients/[id] (13 Dec 2026); old links still work.
import { redirect } from "next/navigation";

export default async function OldClientPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/clients/${(await params).id}`);
}
