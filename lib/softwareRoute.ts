// Assets stage 6 (15 Dec 2026): a route's answer to bad software input.
import { SoftwareInputError } from "@/lib/softwareCore";

export function softwareError(e: unknown) {
  if (e instanceof SoftwareInputError) return Response.json({ error: e.message }, { status: 400 });
  throw e;
}
