// Apps development stage 12 (16 Dec 2026): the PSG Hub connector itself (MCP over HTTP, plain JSON answers, no
// open stream). Public at the edge: every request needs a Bearer pass from signing in, checked here, and reaches
// only the Apps area as the person who allowed it.
import { NextResponse } from "next/server";
import { callTool, hubOrigin, mcpUser, type McpUser } from "@/lib/devMcp";
import { INSTRUCTIONS, SERVER_NAME, SERVER_TITLE, pickProtocol, rpcError, rpcResult, toolsFor, type RpcMsg } from "@/lib/devMcpCore";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function signIn(req: Request) {
  return NextResponse.json(rpcError(null, -32001, "Sign in to the PSG Hub first."), {
    status: 401,
    headers: { "www-authenticate": `Bearer resource_metadata="${hubOrigin(req)}/.well-known/oauth-protected-resource/api/mcp"`, "cache-control": "no-store" },
  });
}

async function answer(m: RpcMsg, who: McpUser): Promise<object | null> {
  if (!m || typeof m !== "object" || m.jsonrpc !== "2.0" || typeof m.method !== "string") return rpcError(m?.id, -32600, "Not a JSON-RPC 2.0 request");
  const isNote = m.id === undefined; // a notification: no answer
  const p = (m.params && typeof m.params === "object" ? m.params : {}) as Record<string, unknown>;
  switch (m.method) {
    case "initialize":
      return rpcResult(m.id, { protocolVersion: pickProtocol(p.protocolVersion), capabilities: { tools: { listChanged: false } }, serverInfo: { name: SERVER_NAME, title: SERVER_TITLE, version: "1.0.0" }, instructions: INSTRUCTIONS });
    case "ping":
      return isNote ? null : rpcResult(m.id, {});
    case "tools/list":
      return rpcResult(m.id, { tools: toolsFor(who.canManage) });
    case "tools/call": {
      if (typeof p.name !== "string") return rpcError(m.id, -32602, "Say which tool");
      return rpcResult(m.id, await callTool(p.name, p.arguments, who));
    }
    case "resources/list": return rpcResult(m.id, { resources: [] });
    case "prompts/list": return rpcResult(m.id, { prompts: [] });
    default:
      if (isNote || m.method.startsWith("notifications/")) return null;
      return rpcError(m.id, -32601, `Unknown method ${m.method}`);
  }
}

export async function POST(req: Request) {
  const who = await mcpUser(req.headers.get("authorization"));
  if (!who) return signIn(req);
  const body = await req.json().catch(() => undefined);
  if (body === undefined) return NextResponse.json(rpcError(null, -32700, "That wasn't JSON"), { status: 400 });
  const list = Array.isArray(body) ? body : [body];
  if (!list.length || list.length > 20) return NextResponse.json(rpcError(null, -32600, "Send 1 to 20 messages"), { status: 400 });
  const out = (await Promise.all(list.map(m => answer(m as RpcMsg, who)))).filter((x): x is object => x !== null);
  if (!out.length) return new NextResponse(null, { status: 202 });
  return NextResponse.json(Array.isArray(body) ? out : out[0], { headers: { "cache-control": "no-store" } });
}

// No server-to-Claude stream: Claude falls back to plain requests
export async function GET(req: Request) {
  if (!(await mcpUser(req.headers.get("authorization")))) return signIn(req);
  return new NextResponse(null, { status: 405, headers: { allow: "POST" } });
}
export async function DELETE() {
  return new NextResponse(null, { status: 405, headers: { allow: "POST" } });
}
