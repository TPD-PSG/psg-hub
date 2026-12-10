// Recruitment: templates and approvers (build plan stage 1, 10 Dec 2026). Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import RecHeader from "../RecHeader";
import RecSettingsView from "./RecSettingsView";
import EmailTemplatesPanel from "./EmailTemplatesPanel";
import DocTemplatesPanel from "./DocTemplatesPanel";
import type { RecSettings } from "@/lib/recruitment";

export const metadata = { title: "Templates and approvers · Recruitment · PSG Hub" };

export default async function RecSettingsPage() {
  const data = await serverApi<RecSettings>("/api/recruitment/settings");
  const ok = data && "companies" in data;
  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <RecHeader on="/recruitment/settings" company={null} companies={[]} filter={false} />
      {ok ? <><RecSettingsView data={data} /><EmailTemplatesPanel admin={data.admin} companies={data.companies.map(c => ({ id: c.id, name: c.name }))} /><DocTemplatesPanel admin={data.admin} /></> : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Recruitment is for Hub staff.</p>}
    </div>
  );
}
