// Assets stage 9 (15 Dec 2026): a route's answer to bad stock check input.
import { CountInputError } from "@/lib/assetCountCore";

export function countError(e: unknown) {
  if (e instanceof CountInputError) return Response.json({ error: e.message }, { status: 400 });
  throw e;
}
