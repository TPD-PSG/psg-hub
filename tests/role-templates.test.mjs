import { run } from "./lib.mjs";
import { readTemplate, mergeTemplates, applyTemplate, STARTER_TEMPLATES, ROLE_TEMPLATES_KEY } from "../lib/roleTemplatesCore.ts";

// Role templates for freelancers, clients and staff (14 Dec 2026)
export default () => run("role-templates", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const MODS = ["productions", "tasks", "finance"];
  let bad = ""; try { readTemplate({ name: "", role: "member" }, MODS); } catch (e) { bad = e.message; }
  ok(/name/.test(bad), "a template needs a name");
  bad = ""; try { readTemplate({ name: "X", role: "admin" }, MODS); } catch (e) { bad = e.message; }
  ok(/member, client or freelancer/.test(bad), "no admin templates");
  const t = readTemplate({ name: "ZZ Office", role: "member", perms: { modules: ["finance", "nope", "finance"], allProductions: true, financeViewOnly: true } }, MODS);
  ok(t.id === "zz-office" && t.perms.modules.join() === "finance" && t.perms.financeViewOnly === true, "only known modules are kept, once");
  ok(mergeTemplates([], []).length === STARTER_TEMPLATES.length && mergeTemplates([], ["staff-pm"]).every(x => x.id !== "staff-pm"), "starters are there unless removed");
  const ap = applyTemplate({ modules: ["x"], allProductions: false, entityIds: [3], hiddenSections: ["a"] }, STARTER_TEMPLATES.find(x => x.id === "staff-pm"));
  ok(ap.entityIds?.[0] === 3 && ap.allProductions === true && ap.hiddenSections === undefined && ap.modules.includes("crew"), "applying keeps company choices and swaps the ticks");

  const before = await db.setting.findUnique({ where: { key: ROLE_TEMPLATES_KEY } });
  try {
    const a = await login(admin.email);
    let j = await (await a("/api/admin/role-templates")).json();
    ok(j.templates.some(x => x.id === "freelancer-crew") && j.templates.some(x => x.role === "client"), "the list has freelancer, client and staff starters");
    let r = await a("/api/admin/role-templates", { method: "POST", body: JSON.stringify({ name: "ZZ LX crew", role: "freelancer", perms: { modules: ["productions"], allProductions: false, hiddenSections: ["budget"] } }) });
    j = await r.json();
    ok(r.ok && j.templates.some(x => x.id === "zz-lx-crew" && !x.builtIn), "a template is saved");
    ok((await a("/api/admin/role-templates", { method: "POST", body: JSON.stringify({ name: "ZZ", role: "admin" }) })).status === 400, "a bad one is refused");
    j = await (await a("/api/admin/role-templates?id=zz-lx-crew", { method: "DELETE" })).json();
    ok(!j.templates.some(x => x.id === "zz-lx-crew"), "and removed");
    const m = await login(member.email);
    ok((await m("/api/admin/role-templates")).status === 403, "staff who aren't admins can't see them");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    if (before) await db.setting.update({ where: { key: ROLE_TEMPLATES_KEY }, data: { value: before.value } });
    else await db.setting.deleteMany({ where: { key: ROLE_TEMPLATES_KEY } });
  }
});
