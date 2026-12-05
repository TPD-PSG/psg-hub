// Meeting poll templates (stage 4): the shared starters and your own. PSG staff only.
import { serverApi } from "@/lib/serverApi";
import TemplatesView, { type TemplateList } from "./TemplatesView";

export const metadata = { title: "Meeting poll templates · PSG Hub" };

export default async function TemplatesPage() {
  const data = await serverApi<TemplateList>("/api/meeting-polls/templates");
  if (!data || !("templates" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Templates are for PSG staff.</p>;
  return <TemplatesView initial={data} />;
}
