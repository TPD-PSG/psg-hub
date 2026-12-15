// Assets stage 3 (15 Dec 2026): a route's answer to bad issue or signing input.
import { IssueInputError } from "@/lib/assetIssueCore";

export function issueError(e: unknown) {
  if (e instanceof IssueInputError) return Response.json({ error: e.message }, { status: 400 });
  throw e;
}
