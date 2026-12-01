// Admin → Terms: the terms and conditions everyone agrees to, and their versions.
import { serverApi } from "@/lib/serverApi";
import TermsAdmin, { type TermsData } from "./TermsAdmin";

export const metadata = { title: "Terms · Admin · PSG Hub" };

export default async function AdminTermsPage() {
  const data = await serverApi<TermsData>("/api/admin/terms");
  return <TermsAdmin initial={data && Array.isArray(data.versions) ? data : null} />;
}
