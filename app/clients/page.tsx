// Clients (13 Dec 2026): their own section, moved out of Business Development. The list arrives with the page.
import { serverApi } from "@/lib/serverApi";
import ClientsView from "./ClientsView";
import type { Client } from "@/app/bd/bdTypes";

export default async function ClientsPage() {
  const clients = await serverApi<Client[]>("/api/clients?all=1");
  return <ClientsView initial={Array.isArray(clients) ? clients : null} />;
}
