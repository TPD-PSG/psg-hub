import { run } from "./lib.mjs";
import { roadmapFields, roadmapTooLong, ROADMAP_BODY_MAX } from "../lib/roadmap.ts";

// Fixes from the Roadmap and Help desk (1 Dec 2026): saved document folders (help desk #5), the PDF
// preview allowed in the page rules, the sign-in page moving on when already signed in, and roadmap
// text refused with a message when too long instead of being cut short.
export default () => run("roadmap-helpdesk-fixes", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , , admin] = users;
  const json = r => r.json();
  const made = { prod: null, items: [] };
  try {
    // ── Roadmap limits ───────────────────────────────────────────────────────
    const long = "x".repeat(ROADMAP_BODY_MAX + 5);
    ok("error" in roadmapFields({ title: "Idea", body: long }, true) && /Nothing was saved/.test(roadmapTooLong({ body: long })), "details over the limit are refused with a message, not cut short");
    ok(roadmapFields({ title: "Idea", body: "y".repeat(9000) }, true).data?.body.length === 9000, "…and 9,000 characters (over the old 4,000) are kept whole");
    ok("error" in roadmapFields({ title: "t".repeat(201) }, true), "a title over 200 characters is refused too");
    const a = await login(admin.email);
    let r = await a("/api/roadmap", { method: "POST", body: JSON.stringify({ title: "Too long test idea", body: long }) });
    ok(r.status === 400 && /limit/.test((await json(r)).error), "the Hub roadmap refuses it with the reason");
    r = await a("/api/roadmap", { method: "POST", body: JSON.stringify({ title: "Long test idea", body: "z".repeat(6000) }) });
    const item = await json(r); made.items.push(item.id);
    ok(r.status === 201 && item.body.length === 6000, "a long description saves in full");

    // ── Document folders (help desk #5) ──────────────────────────────────────
    made.prod = await db.production.create({ data: { name: "Folder test show", type: "tour" } });
    const F = `/api/productions/${made.prod.id}/documents/folders`;
    r = await a(F, { method: "POST", body: JSON.stringify({ path: "Contracts" }) });
    ok(r.status === 201, "a new folder is saved");
    ok((await a(F, { method: "POST", body: JSON.stringify({ path: "Contracts" }) })).status === 409, "the same folder can't be made twice");
    ok((await a(F, { method: "POST", body: JSON.stringify({ path: "Contracts/Crew" }) })).status === 201 && (await a(F, { method: "POST", body: JSON.stringify({ path: "A/B/C" }) })).status === 400, "a folder can go inside another, one level deep");
    ok((await a(F, { method: "POST", body: JSON.stringify({ path: " " }) })).status === 400, "a folder needs a name");
    const p = (await json(await a(`/api/productions/${made.prod.id}`)));
    const paths = (p.documentFolders ?? p.production?.documentFolders ?? []).map(f => f.path);
    ok(paths.includes("Contracts") && paths.includes("Contracts/Crew"), "the empty folders come with the production, so they show straight away");
    ok([401, 302, 307].includes((await anon(F, { method: "POST", body: JSON.stringify({ path: "X" }) })).status), "signed out, no folders are made");

    // ── PDF preview and sign-in ──────────────────────────────────────────────
    const csp = (await anon("/login")).headers.get("content-security-policy") ?? "";
    ok(/object-src 'self' blob:/.test(csp) && /frame-ancestors 'self'/.test(csp) && !/frame-ancestors[^;]*\*/.test(csp), "the page rules let the PDF viewer show the page's own previews (and still stop other sites framing the Hub)");
    r = await a("/login");
    ok(r.status === 307 && new URL(r.headers.get("location"), "http://x").pathname === "/", "opening the sign-in page when already signed in goes to the Hub");
    r = await a("/login?callbackUrl=%2Ftasks");
    ok(r.status === 307 && new URL(r.headers.get("location"), "http://x").pathname === "/tasks", "…or to the page they were heading for");
    r = await a("/login?callbackUrl=https%3A%2F%2Fevil.example%2F");
    ok(r.status === 307 && new URL(r.headers.get("location"), "http://x").pathname === "/" && !/evil/.test(r.headers.get("location")), "…never to another site");
    ok((await anon("/login")).status === 200, "signed out, the sign-in page shows as usual");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    if (made.items.length) await db.roadmapItem.deleteMany({ where: { id: { in: made.items } } }).catch(() => {});
    await db.roadmapItem.deleteMany({ where: { title: { in: ["Too long test idea", "Long test idea"] } } }).catch(() => {});
  }
});
