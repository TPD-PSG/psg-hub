import { run } from "./lib.mjs";
import { canEditProductions } from "../lib/permissions.ts";

// "Can edit production settings" (3 Dec 2026): staff ticked in Admin → Users can edit and archive the
// productions they can open. Deleting stays admin-only; freelancers and clients never get it.
export default () => run("production-editors", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const tick = JSON.stringify({ modules: ["productions"], allProductions: false, editProductions: true });
  ok(canEditProductions("admin", null) && !canEditProductions("member", null), "admins can; staff can't unless ticked");
  ok(canEditProductions("member", tick) && !canEditProductions("freelancer", tick) && !canEditProductions("client", tick), "the tick only counts for staff logins");

  const before = await db.user.findMany({ where: { id: { in: [member.id, free.id] } }, select: { id: true, permissions: true } });
  let prod = null, other = null;
  try {
    prod = await db.production.create({ data: { name: "Editors test show", type: "play", status: "planning" } });
    other = await db.production.create({ data: { name: "Editors other show", type: "play", status: "planning" } });
    await db.productionTeam.create({ data: { productionId: prod.id, userId: member.id } });
    const edit = (who, id, body) => who(`/api/productions/${id}`, { method: "PATCH", body: JSON.stringify(body) });
    const put = (who, id, name) => who(`/api/productions/${id}`, { method: "PUT", body: JSON.stringify({ name, type: "play", status: "planning" }) });

    // Not ticked yet
    let m = await login(member.email);
    ok((await put(m, prod.id, "Renamed")).status === 403, "staff without the tick can't edit");
    ok((await edit(m, prod.id, { archived: true })).status === 403, "…or archive");

    // Ticked
    await db.user.update({ where: { id: member.id }, data: { permissions: tick } });
    await db.user.update({ where: { id: free.id }, data: { permissions: tick } });
    m = await login(member.email);
    let r = await put(m, prod.id, "Renamed by staff");
    ok(r.status === 200 && (await db.production.findUnique({ where: { id: prod.id } })).name === "Renamed by staff", "ticked staff can edit a production they're on");
    r = await edit(m, prod.id, { archived: true });
    ok(r.status === 200 && (await db.production.findUnique({ where: { id: prod.id } })).archived === true, "…and archive it");
    await edit(m, prod.id, { archived: false });
    ok((await put(m, other.id, "Not mine")).status === 403, "not a production they can't open (team only)");
    ok((await m(`/api/productions/${prod.id}`, { method: "DELETE" })).status === 403, "deleting stays admin-only");
    const f = await login(free.email);
    ok((await put(f, prod.id, "Freelancer")).status === 403, "a freelancer with the tick still can't");
    const c = await login(client.email);
    ok((await put(c, prod.id, "Client")).status === 403, "nor a client");
    const a = await login(admin.email);
    ok((await put(a, other.id, "Admin edit")).status === 200, "admins still can");
  } finally {
    for (const u of before) await db.user.update({ where: { id: u.id }, data: { permissions: u.permissions } });
    for (const p of [prod, other]) if (p) await db.production.delete({ where: { id: p.id } }).catch(() => {});
  }
});
