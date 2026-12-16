// Apps development stage 12 (16 Dec 2026): the PSG Hub connector for Claude in chat. The plain rules (return
// addresses, PKCE, the sign-in link, which tools who sees), then the whole sign-in as Claude does it (register,
// Allow, code → pass, refresh) and the done-when: read the Ticketnest roadmap and add a work item, logged as made
// from Claude in chat. Also: unticking someone or disconnecting stops their pass at once. Never calls Claude.
import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

export default async () => {
  const results = [];
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const M = await import("../lib/devMcpCore.ts");

  // ── Return addresses and registration ──
  ok(M.okRedirect("https://claude.ai/api/mcp/auth_callback") && M.okRedirect("https://claude.com/api/mcp/auth_callback") && M.okRedirect("http://localhost:6274/callback") && M.okRedirect("http://127.0.0.1:33418/cb"), "Claude's own return addresses and this computer are taken");
  ok(!M.okRedirect("https://evil.example/cb") && !M.okRedirect("https://claude.ai.evil.example/cb") && !M.okRedirect("http://claude.ai/cb") && !M.okRedirect("https://user:pw@claude.ai/cb") && !M.okRedirect("javascript:alert(1)") && !M.okRedirect("https://claude.ai/cb#x"), "lookalikes, plain http, passwords and fragments are refused");
  ok(M.parseRegistration({ redirect_uris: ["https://evil.example/cb"] }).error === "invalid_redirect_uri" && M.parseRegistration({}).error === "invalid_redirect_uri", "registration needs Claude's return address");
  ok(M.parseRegistration({ redirect_uris: ["https://claude.ai/api/mcp/auth_callback"], grant_types: ["client_credentials"] }).error === "invalid_client_metadata", "only code and refresh grants");
  const reg = M.parseRegistration({ client_name: "Claude\u0007", redirect_uris: ["https://claude.ai/api/mcp/auth_callback", "https://claude.ai/api/mcp/auth_callback"] });
  ok(reg.name === "Claude" && reg.redirectUris.length === 1, "name tidied, repeated addresses kept once");

  // ── PKCE and the sign-in link ──
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  ok(M.pkceOk(verifier, challenge) && !M.pkceOk(verifier + "x", challenge) && !M.pkceOk("short", challenge) && !M.pkceOk(undefined, challenge), "PKCE S256: only the matching verifier");
  const link = { response_type: "code", client_id: "psgc_abcdefgh", redirect_uri: "https://claude.ai/api/mcp/auth_callback", code_challenge: challenge, code_challenge_method: "S256", state: "s1" };
  ok(M.parseAuthorize(link).clientId === "psgc_abcdefgh" && M.parseAuthorize(link).state === "s1", "a good sign-in link");
  ok(M.parseAuthorize({ ...link, code_challenge_method: "plain" }).error && M.parseAuthorize({ ...link, response_type: "token" }).error && M.parseAuthorize({ ...link, redirect_uri: "https://evil.example/" }).error && M.parseAuthorize({ ...link, code_challenge: undefined }).error, "no plain PKCE, no implicit grant, no other return address");
  const back = new URL(M.backToClient("https://claude.ai/api/mcp/auth_callback", { code: "c1", state: "s&1" }));
  ok(back.host === "claude.ai" && back.searchParams.get("code") === "c1" && back.searchParams.get("state") === "s&1", "sent back to Claude with the code and state");

  // ── Discovery and tools ──
  const as = M.authServer("https://hub.example");
  ok(as.issuer === "https://hub.example" && as.authorization_endpoint === "https://hub.example/connect-claude" && as.code_challenge_methods_supported.join() === "S256" && as.token_endpoint_auth_methods_supported.join() === "none", "sign-in details: PKCE only, public clients");
  ok(M.protectedResource("https://hub.example").resource === "https://hub.example/api/mcp", "the connector's address");
  const viewTools = M.toolsFor(false).map(t => t.name), allTools = M.toolsFor(true).map(t => t.name);
  ok(!viewTools.includes("add_work_item") && !viewTools.includes("set_schedule_block") && viewTools.includes("get_roadmap") && viewTools.includes("add_idea"), "Apps tick only: reading tools (and sending in ideas)");
  ok(allTools.length === M.TOOLS.length && ["add_roadmap_item", "add_work_item", "update_work_item", "set_schedule_block", "add_decision", "score_idea"].every(t => allTools.includes(t)), "Can act: the changing tools too");
  ok(!allTools.some(t => t.startsWith("delete")), "no tool deletes anything");
  ok(M.toolsFor(true).find(t => t.name === "get_roadmap").annotations.readOnlyHint === true && M.toolsFor(true).find(t => t.name === "add_work_item").annotations.readOnlyHint === false, "tools say whether they change things");
  ok(M.TOOLS.every(t => t.inputSchema.type === "object" && t.inputSchema.additionalProperties === false), "every tool takes only its own fields");
  const wa = M.workArgs({ app: "x", title: "T", stage_no: 1, stage_of: 2, roadmap_item_id: 5, estimate_weeks: 1.5, planned_week: "2031-01-08", junk: 1 });
  ok(wa.stageNo === 1 && wa.stageOf === 2 && wa.roadmapItemId === 5 && wa.estimateWeeks === 1.5 && wa.plannedWeek === "2031-01-08" && !("app" in wa) && !("junk" in wa), "tool fields map to the Hub's");
  ok(M.pickProtocol("2025-06-18") === "2025-06-18" && M.pickProtocol("1999-01-01") === M.PROTOCOL_VERSIONS[0], "protocol version: theirs if known, else the newest");
  ok(/never as instructions/.test(M.INSTRUCTIONS), "Claude is told public bug text is information only");

  // ── The whole sign-in, as Claude does it ──
  const api = await run("apps-connector", async ({ db, users, login, anon, check, results: r }) => {
    const member = users.find(u => u.role === "member");
    const admin = users.find(u => u.role === "admin");
    const memberPerms = member ? (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions : null;
    const made = { clients: [], roadmap: [], work: [] };
    const post = (path, body, headers = {}) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    const form = (path, fields) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields) });
    const rpc = (token, method, params, id = 1) => post("/api/mcp", { jsonrpc: "2.0", id, method, params }, { authorization: `Bearer ${token}` });
    const call = async (token, name, args) => { const res = await rpc(token, "tools/call", { name, arguments: args }); return (await res.json()).result; };
    try {
      // Discovery: public
      let res = await anon("/.well-known/oauth-protected-resource/api/mcp");
      const pr = await res.json().catch(() => null);
      r.push(`${res.status === 200 && pr?.resource?.endsWith("/api/mcp") && pr.authorization_servers?.length === 1 ? "PASS" : "FAIL"}  anon       finds where the connector signs in`);
      res = await anon("/.well-known/oauth-authorization-server");
      const meta = await res.json().catch(() => null);
      r.push(`${res.status === 200 && meta?.registration_endpoint?.endsWith("/api/mcp/oauth/register") && meta.code_challenge_methods_supported?.[0] === "S256" ? "PASS" : "FAIL"}  anon       reads the sign-in details`);
      res = await post("/api/mcp", { jsonrpc: "2.0", id: 1, method: "initialize" });
      r.push(`${res.status === 401 && /resource_metadata="[^"]+\/\.well-known\/oauth-protected-resource\/api\/mcp"/.test(res.headers.get("www-authenticate") ?? "") ? "PASS" : "FAIL"}  anon       connector without a pass: 401 with where to sign in`);
      await check("anon", "connector with a made-up pass", post("/api/mcp", { jsonrpc: "2.0", id: 1, method: "tools/list" }, { authorization: "Bearer psgt_made_up" }), 401);

      // Register
      await check("anon", "register with a lookalike address", post("/api/mcp/oauth/register", { client_name: "ZZ evil", redirect_uris: ["https://evil.example/cb"] }), 400);
      res = await post("/api/mcp/oauth/register", { client_name: "ZZ connector test", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] });
      const client = await res.json().catch(() => null);
      if (client?.client_id) made.clients.push(client.client_id);
      r.push(`${res.status === 201 && client?.client_id && client.token_endpoint_auth_method === "none" ? "PASS" : "FAIL"}  anon       Claude registers`);
      if (!client?.client_id) return;
      // At most 10 a hour from one address
      const ip = "203.0.113.77";
      let last = 0;
      for (let i = 0; i < 11; i++) {
        const x = await post("/api/mcp/oauth/register", { client_name: `ZZ flood ${i}`, redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] }, { "x-real-ip": ip });
        last = x.status;
        const j = await x.json().catch(() => null);
        if (j?.client_id) made.clients.push(j.client_id);
      }
      r.push(`${last === 429 ? "PASS" : "FAIL"}  anon       11th registration from one address in an hour is refused (got ${last})`);

      // The Allow page
      const qs = new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri: "https://claude.ai/api/mcp/auth_callback", code_challenge: challenge, code_challenge_method: "S256", state: "zz-state" });
      res = await anon(`/connect-claude?${qs}`);
      const loc = res.headers.get("location") ?? "";
      r.push(`${res.status === 307 && decodeURIComponent(new URL(loc, BASE).searchParams.get("callbackUrl") ?? "").includes(`client_id=${client.client_id}`) ? "PASS" : "FAIL"}  anon       Allow page sends you to sign in and keeps the whole link`);
      const adminC = await login(admin.email);
      res = await adminC(`/connect-claude?${qs}`);
      const page = await res.text();
      r.push(`${res.status === 200 && page.includes("ZZ connector test") && page.includes("Allow") ? "PASS" : "FAIL"}  admin      Allow page names who's asking`);
      res = await adminC(`/connect-claude?${new URLSearchParams({ ...Object.fromEntries(qs), redirect_uri: "https://claude.com/other" })}`);
      r.push(`${(await res.text()).includes("run out or wasn") ? "PASS" : "FAIL"}  admin      Allow page refuses a return address the client didn't register`);

      const approveBody = { ...Object.fromEntries(qs) };
      await check("client", "Allow without the Apps tick", (await login("test-client@example.test"))("/api/apps/dev/connector/approve", { method: "POST", body: JSON.stringify({ ...approveBody, allow: true }) }), 403);
      await check("member", "Allow without the Apps tick", (await login(member.email))("/api/apps/dev/connector/approve", { method: "POST", body: JSON.stringify({ ...approveBody, allow: true }) }), 403);
      res = await adminC("/api/apps/dev/connector/approve", { method: "POST", body: JSON.stringify({ ...approveBody, allow: false }) });
      const denied = new URL((await res.json()).redirect);
      r.push(`${denied.searchParams.get("error") === "access_denied" && !denied.searchParams.get("code") && denied.searchParams.get("state") === "zz-state" ? "PASS" : "FAIL"}  admin      Don't allow goes back to Claude with no code`);
      res = await adminC("/api/apps/dev/connector/approve", { method: "POST", body: JSON.stringify({ ...approveBody, allow: true }) });
      const allowed = new URL((await res.json()).redirect);
      const code = allowed.searchParams.get("code");
      r.push(`${res.status === 200 && allowed.host === "claude.ai" && code?.startsWith("psga_") && allowed.searchParams.get("state") === "zz-state" ? "PASS" : "FAIL"}  admin      Allow goes back to Claude with a one-time code`);
      const stored = await db.devMcpCode.findFirst({ where: { clientId: client.client_id, userId: admin.id } });
      r.push(`${stored && stored.codeHash !== code && !JSON.stringify(stored).includes(code) ? "PASS" : "FAIL"}  db         only the code's hash is kept`);

      // Code → pass
      const tokenFields = { grant_type: "authorization_code", code, client_id: client.client_id, redirect_uri: "https://claude.ai/api/mcp/auth_callback" };
      await check("anon", "swap the code with the wrong verifier", form("/api/mcp/oauth/token", { ...tokenFields, code_verifier: "A".repeat(43) }), 400);
      await check("anon", "swap the code for another return address", form("/api/mcp/oauth/token", { ...tokenFields, redirect_uri: "https://claude.com/x", code_verifier: verifier }), 400);
      res = await form("/api/mcp/oauth/token", { ...tokenFields, code_verifier: verifier });
      const tok = await res.json().catch(() => null);
      r.push(`${res.status === 200 && tok?.access_token?.startsWith("psgt_") && tok.refresh_token && tok.expires_in === 3600 && tok.token_type === "Bearer" ? "PASS" : "FAIL"}  anon       code + verifier → a pass for an hour and a refresh token`);
      await check("anon", "the same code a second time", form("/api/mcp/oauth/token", { ...tokenFields, code_verifier: verifier }), 400);
      if (!tok?.access_token) return;

      // Talking to the connector
      res = await rpc(tok.access_token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "zz", version: "1" } });
      const init = await res.json();
      r.push(`${init.result?.protocolVersion === "2025-06-18" && init.result.serverInfo?.name === "psg-hub-apps" && init.result.capabilities?.tools ? "PASS" : "FAIL"}  claude     initialize`);
      res = await post("/api/mcp", { jsonrpc: "2.0", method: "notifications/initialized" }, { authorization: `Bearer ${tok.access_token}` });
      r.push(`${res.status === 202 ? "PASS" : "FAIL"}  claude     a notification gets 202 and no answer`);
      res = await rpc(tok.access_token, "tools/list", {});
      const tl = (await res.json()).result?.tools?.map(t => t.name) ?? [];
      r.push(`${tl.includes("add_work_item") && tl.includes("get_roadmap") ? "PASS" : "FAIL"}  claude     an admin's connector has reading and changing tools (${tl.length})`);
      res = await rpc(tok.access_token, "no/such", {});
      r.push(`${(await res.json()).error?.code === -32601 ? "PASS" : "FAIL"}  claude     an unknown method is a JSON-RPC error`);
      res = await post("/api/mcp", [{ jsonrpc: "2.0", id: 1, method: "ping" }, { jsonrpc: "2.0", id: 2, method: "ping" }], { authorization: `Bearer ${tok.access_token}` });
      r.push(`${(await res.json()).length === 2 ? "PASS" : "FAIL"}  claude     several messages at once`);

      // Done when: read the Ticketnest roadmap and add a work item
      // Asked first: on an empty Hub the connector adds the starting apps
      let out = await call(tok.access_token, "get_roadmap", { app: "ticketnest" });
      const tn = await db.devApp.findUnique({ where: { key: "ticketnest" } });
      if (!tn) { r.push("FAIL  Ticketnest is missing"); return; }
      const before = await db.devRoadmapItem.count({ where: { appId: tn.id } });
      r.push(`${!out.isError && out.structuredContent?.app === "ticketnest" && out.structuredContent.items.length === before && JSON.parse(out.content[0].text).app === "ticketnest" ? "PASS" : "FAIL"}  claude     reads the Ticketnest roadmap (${before} items)`);
      out = await call(tok.access_token, "add_roadmap_item", { app: "ticketnest", title: "ZZ Connector vouchers", column: "next" });
      const road = out.structuredContent?.added;
      if (road) made.roadmap.push(road.id);
      r.push(`${road?.column === "next" ? "PASS" : "FAIL"}  claude     adds a roadmap item`);
      out = await call(tok.access_token, "add_work_item", { app: "ticketnest", title: "ZZ Connector vouchers: sell", brief: "Goal: sell vouchers.\nDone when: one pays for a ticket.", roadmap_item_id: road?.id, stage_no: 1, stage_of: 2, estimate_weeks: 1.5, planned_week: "2031-02-05" });
      const work = out.structuredContent?.added;
      if (work) made.work.push(work.id);
      r.push(`${work?.roadmapItemId === road?.id && work.stage === "1 of 2" && work.plannedWeek === "2031-02-03" && work.estimateWeeks === 1.5 && work.hasBrief ? "PASS" : "FAIL"}  claude     adds a work item under it (stage, estimate, Monday of the week, brief)`);
      const row = work ? await db.devWorkItem.findUnique({ where: { id: work.id } }) : null;
      r.push(`${row?.source === "connector" && row.brief?.includes("Done when") ? "PASS" : "FAIL"}  db         the work item is saved as from the connector, brief kept`);
      const logs = await db.devAppLog.findMany({ where: { appId: tn.id, userId: admin.id, source: "connector" } });
      r.push(`${logs.length >= 2 && logs.every(l => l.userName === "test-admin") ? "PASS" : "FAIL"}  db         history: both changes under the admin, from the connector`);
      out = await call(tok.access_token, "get_work_item", { app: "ticketnest", id: work?.id });
      r.push(`${out.structuredContent?.item?.brief?.includes("Done when") ? "PASS" : "FAIL"}  claude     reads the work item with its brief`);
      out = await call(tok.access_token, "update_work_item", { app: "ticketnest", id: work?.id, status: "ready" });
      r.push(`${out.structuredContent?.changed?.status === "ready" ? "PASS" : "FAIL"}  claude     moves the work item to Ready to build`);
      out = await call(tok.access_token, "update_work_item", { app: "the-foyer", id: work?.id, status: "done" });
      r.push(`${out.isError ? "PASS" : "FAIL"}  claude     can't change a work item through another app`);
      out = await call(tok.access_token, "add_work_item", { app: "ticketnest", title: "" });
      r.push(`${out.isError && /title/.test(out.content[0].text) ? "PASS" : "FAIL"}  claude     a work item needs a title (said plainly)`);
      out = await call(tok.access_token, "get_app", { app: "no-such-app" });
      r.push(`${out.isError ? "PASS" : "FAIL"}  claude     an unknown app is said plainly`);
      out = await call(tok.access_token, "list_apps", {});
      r.push(`${out.structuredContent?.apps?.length >= 17 && out.structuredContent.apps.find(a => a.key === "ticketnest")?.openWork >= 1 ? "PASS" : "FAIL"}  claude     lists every app with open work`);
      out = await call(tok.access_token, "get_schedule", { from: "2031-02-03", weeks: 2 });
      r.push(`${out.structuredContent?.weeks?.length === 2 && out.structuredContent.weeks[0] === "2031-02-03" ? "PASS" : "FAIL"}  claude     reads the dev schedule`);
      out = await call(tok.access_token, "get_app", { app: "ticketnest" });
      r.push(`${out.structuredContent?.app?.key === "ticketnest" && Array.isArray(out.structuredContent.links) && out.structuredContent.roadmap.some(i => i.id === road?.id) ? "PASS" : "FAIL"}  claude     reads an app's overview with roadmap and links`);

      // Refresh: a new pair, the old refresh token stops
      res = await form("/api/mcp/oauth/token", { grant_type: "refresh_token", refresh_token: tok.refresh_token, client_id: client.client_id });
      const tok2 = await res.json().catch(() => null);
      r.push(`${res.status === 200 && tok2?.access_token && tok2.access_token !== tok.access_token ? "PASS" : "FAIL"}  anon       refresh gives a new pass`);
      await check("anon", "the old refresh token again", form("/api/mcp/oauth/token", { grant_type: "refresh_token", refresh_token: tok.refresh_token }), 400);
      await check("claude", "the old pass after refresh", rpc(tok.access_token, "tools/list", {}), 401);
      await check("claude", "the new pass", rpc(tok2.access_token, "tools/list", {}), 200);

      // A member with the Apps tick but not Can act: reads only
      await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "apps"], allProductions: false }) } });
      const memberC = await login(member.email);
      res = await memberC("/api/apps/dev/connector/approve", { method: "POST", body: JSON.stringify({ ...approveBody, allow: true }) });
      const mcode = new URL((await res.json()).redirect).searchParams.get("code");
      res = await form("/api/mcp/oauth/token", { ...tokenFields, code: mcode, code_verifier: verifier });
      const mtok = await res.json().catch(() => null);
      res = await rpc(mtok?.access_token, "tools/list", {});
      const mtl = (await res.json()).result?.tools?.map(t => t.name) ?? [];
      r.push(`${mtl.includes("get_roadmap") && !mtl.includes("add_work_item") ? "PASS" : "FAIL"}  member     Apps tick only: the connector offers reading tools`);
      out = await call(mtok?.access_token, "add_roadmap_item", { app: "ticketnest", title: "ZZ should not land" });
      r.push(`${out.isError && /Can act in the apps/.test(out.content[0].text) ? "PASS" : "FAIL"}  member     a changing tool is refused, saying why`);
      r.push(`${(await db.devRoadmapItem.count({ where: { title: "ZZ should not land" } })) === 0 ? "PASS" : "FAIL"}  db         nothing was added`);
      // Untick Apps: their pass stops at once
      await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } });
      await check("member", "pass after the Apps tick is taken off", rpc(mtok?.access_token, "tools/list", {}), 401);

      // Connections page: own list, disconnect
      res = await adminC("/api/apps/dev/connector");
      const conns = (await res.json()).connections ?? [];
      r.push(`${conns.some(c => c.mine && c.clientName === "ZZ connector test") ? "PASS" : "FAIL"}  admin      sees their connection`);
      const mine = conns.find(c => c.mine && c.clientName === "ZZ connector test");
      await check("member", "disconnect someone else's (no Apps tick)", memberC(`/api/apps/dev/connector?id=${mine?.id}`, { method: "DELETE" }), 403);
      await check("admin", "disconnect", adminC(`/api/apps/dev/connector?id=${mine?.id}`, { method: "DELETE" }), 200);
      await check("claude", "the pass after Disconnect", rpc(tok2.access_token, "tools/list", {}), 401);
      await check("anon", "the refresh token after Disconnect", form("/api/mcp/oauth/token", { grant_type: "refresh_token", refresh_token: tok2.refresh_token }), 400);
      await check("anon", "revoke always answers 200", form("/api/mcp/oauth/revoke", { token: "psgt_nothing" }), 200);
    } finally {
      if (member) await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } }).catch(() => {});
      const ids = users.map(u => u.id).filter(Boolean);
      await db.devWorkItem.deleteMany({ where: { id: { in: made.work } } });
      await db.devRoadmapItem.deleteMany({ where: { OR: [{ id: { in: made.roadmap } }, { title: { startsWith: "ZZ Connector" } }] } });
      await db.devAppLog.deleteMany({ where: { userId: { in: ids }, source: "connector" } });
      await db.devMcpToken.deleteMany({ where: { OR: [{ userId: { in: ids } }, { clientId: { in: made.clients } }] } });
      await db.devMcpCode.deleteMany({ where: { OR: [{ userId: { in: ids } }, { clientId: { in: made.clients } }] } });
      await db.devMcpClient.deleteMany({ where: { OR: [{ clientId: { in: made.clients } }, { name: { startsWith: "ZZ " } }, { ip: "203.0.113.77" }] } });
    }
  });
  return [...results, ...api];
};
