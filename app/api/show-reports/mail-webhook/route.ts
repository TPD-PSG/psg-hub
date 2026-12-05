// Microsoft 365 calls this the moment a new email lands in the reports inbox (lib/mailWatch.ts), and
// the Hub runs the report import straight away. Open to Microsoft (no sign-in): each message must
// carry our secret, and all it can do is start the same import the schedule runs.
import { NextResponse } from "next/server";
import { isOurs, importNow } from "@/lib/mailWatch";
import { validationReply } from "@/lib/mailWatchCore";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  // Setting up: Microsoft checks we answer, by sending a token to echo back
  const token = validationReply(req.url);
  if (token !== null) return new NextResponse(token, { status: 200, headers: { "Content-Type": "text/plain" } });

  const body = await req.json().catch(() => null) as { value?: { clientState?: unknown }[] } | null;
  const ok = Array.isArray(body?.value) && body.value.some(v => isOurs(v?.clientState));
  if (ok) void importNow();
  // Always "accepted" quickly (Microsoft retries slow answers); someone without the secret learns nothing
  return new NextResponse(null, { status: 202 });
}
