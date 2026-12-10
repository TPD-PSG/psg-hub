// Group H&S stage 7 (11 Dec 2026): Show RAMS and CPPs (board 9). Every show's H&S pack and the library of
// show risk assessments. Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import HsHeader from "../HsHeader";
import ShowRamsView from "./ShowRamsView";
import type { ShowRamsPage } from "@/lib/hsShow";

export const metadata = { title: "Show RAMS and CPPs · Health & Safety · PSG Hub" };

export default async function ShowRamsRoute() {
  const data = await serverApi<ShowRamsPage>("/api/hs/show-packs");
  const ok = data && "packs" in data;
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <HsHeader on="/health-safety/show-rams" company={null} companies={[]} />
      {ok ? <ShowRamsView data={data} /> : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Show RAMS and CPPs are for Hub staff.</p>}
    </div>
  );
}
