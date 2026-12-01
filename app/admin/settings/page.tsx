// Server side of Admin → Hub Settings: settings, quick links and system status arrive with the
// page (same API and checks as the browser).
import { serverApi } from "@/lib/serverApi";
import type { JobStatus } from "@/lib/job-status";
import type { Attention } from "@/lib/importAttention";
import type { EntityRow } from "@/lib/entities";
import SettingsView, { type QuickLink } from "./SettingsView";
import type { WhatsAppStatus } from "./WhatsAppPanel";

export default async function AdminSettingsPage() {
  const [settings, links, status, entities, whatsapp] = await Promise.all([
    serverApi<Record<string, string>>("/api/settings"),
    serverApi<QuickLink[]>("/api/quicklinks"),
    serverApi<{ jobs: JobStatus[]; attention: Attention | null }>("/api/admin/status"),
    serverApi<EntityRow[]>("/api/entities"),
    serverApi<WhatsAppStatus>("/api/admin/whatsapp"),
  ]);
  const ok = settings && typeof settings === "object" && !Array.isArray(settings) && Array.isArray(links);
  return <SettingsView initial={ok ? { settings, links, jobs: Array.isArray(status?.jobs) ? status.jobs : null, attention: status?.attention ?? null, entities: Array.isArray(entities) ? entities : null, whatsapp: whatsapp && typeof whatsapp === "object" && "catalogue" in whatsapp ? whatsapp : null } : null} />;
}
