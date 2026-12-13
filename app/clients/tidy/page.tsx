// Tidy clients (13 Dec 2026): look-alike clients to merge (admins), and a Companies House check that fills in
// missing company numbers and addresses one client at a time.
import { auth } from "@/auth";
import TidyView from "./TidyView";

export default async function TidyPage() {
  const role = ((await auth())?.user as { role?: string } | undefined)?.role;
  return <TidyView admin={role === "admin"} />;
}
