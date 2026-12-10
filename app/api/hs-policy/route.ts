// Group H&S stage 2: the policy in force (or ?v=<token> for a version), public: crew and freelancers
// read it from the sign-up form and their booking links.
import { NextResponse } from "next/server";
import { publicPolicy } from "@/lib/hsPolicyPublic";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const t = new URL(req.url).searchParams.get("v");
  const p = await publicPolicy(t && /^[A-Za-z0-9_-]{16,64}$/.test(t) ? t : null);
  if (!p) return NextResponse.json({ error: "No policy has been issued yet" }, { status: 404 });
  const { id: _id, ...rest } = p; // eslint-disable-line @typescript-eslint/no-unused-vars
  return NextResponse.json(rest);
}
