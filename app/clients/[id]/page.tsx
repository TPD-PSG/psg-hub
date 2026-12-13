// Server side of a client's page: everything about the client arrives with the page.
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import { auth } from "@/auth";
import { canAccess, parsePerms } from "@/lib/permissions";
import ClientView, { type ClientDetail } from "./ClientView";
import type { UserOption } from "@/app/bd/BDView";

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const [client, users] = await Promise.all([serverApi<ClientDetail>(`/api/clients/${id}`), serverApi<UserOption[]>("/api/users")]);
  if (!client || !("id" in client)) notFound();
  // Finance (not view only) set the client's credit terms for crew jobs (12 Dec 2026)
  const u = (await auth())?.user as { role?: string; permissions?: string | null } | undefined;
  const p = parsePerms(u?.permissions ?? null);
  const canCredit = !!u && (u.role === "admin" || (u.role === "member" && canAccess(p, "finance", u.role) && !p.financeViewOnly));
  return <ClientView initial={client} users={Array.isArray(users) ? users : []} canCredit={canCredit} />;
}
