// Tenders library (build brief, stage 2): answers, case studies, policies and certificates, company
// profile and CVs. Directors and BD only; loaded through the same API as the browser.
import { serverApi } from "@/lib/serverApi";
import LibraryView, { type LibraryPageData } from "./LibraryView";

export const metadata = { title: "Answer library · PSG Hub" };

export default async function LibraryPage() {
  const data = await serverApi<LibraryPageData>("/api/tenders/library");
  if (!data || !("answers" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>The tenders library is for directors and BD.</p>;
  return <div className="nl-scope"><LibraryView initial={data} /></div>;
}
