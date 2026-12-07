import { run, BASE } from "./lib.mjs";
import { projectLogoUrl } from "../lib/projectLogo.ts";

// A TWS build's project logo (8 Dec 2026, Toby): uploaded at the top of the build page, else its
// production's logo. It's on the build's quotes, variations, collection pack and all its labels,
// not on purchase orders. Staff upload or remove it; the build's own client can see it.
export default () => run("project-logo", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const m = await login(member.email), f = await login(free.email), c = await login(client.email), a = await login(admin.email);
  const form = (who, url, fd, method = "POST") => fetch(BASE + url, { method, body: fd, headers: { cookie: who.cookie } });
  const made = { entity: null, prod: null, client: null, oldClientId: undefined };
  try {
    ok(projectLogoUrl({ id: 5, files: [{ id: 9 }], forProduction: { logoUrl: "/p.png" } }) === "/api/build-packages/5/artwork?v=9", "the build's own logo comes first");
    ok(projectLogoUrl({ id: 5, files: [], forProduction: { logoUrl: "/p.png" } }) === "/p.png" && projectLogoUrl({ id: 5, files: [], forProduction: null }) === null, "…else its production's, else none");

    made.entity = await db.entity.create({ data: { name: "Project logo test co", slug: "project-logo-test", hasSpace: true } });
    made.prod = await db.production.create({ data: { name: "Project Logo Test Show", type: "musical", logoUrl: "/api/production-logos/project-logo-test.png" } });
    made.client = await db.client.create({ data: { name: "Project logo test client", type: "other" } });
    made.oldClientId = (await db.user.findUnique({ where: { id: client.id }, select: { clientId: true } })).clientId;
    await db.user.update({ where: { id: client.id }, data: { clientId: made.client.id } });
    const job = await db.job.create({ data: { number: "J-2099-972", title: "Project logo test build", jobType: "workshop", entityId: made.entity.id, forProductionId: made.prod.id, clientId: made.client.id } });
    const L = `/api/build-packages/${job.id}`;

    let d = await (await m(`${L}/logo`)).json();
    ok(d.url === made.prod.logoUrl && d.own === false && d.canChange === true, "with none of its own, the build shows its production's logo");
    const fd = new FormData();
    fd.append("artwork", new Blob([PNG], { type: "image/png" }), "logo.png");
    ok((await form(f, `${L}/artwork`, fd)).status === 403, "staff logins (freelancers) can't change it");
    ok((await form(m, `${L}/artwork`, fd)).status === 201, "PSG staff upload the project logo");
    d = await (await m(`${L}/logo`)).json();
    ok(d.own === true && /\/artwork\?v=\d+$/.test(d.url), "…and the build shows its own");
    ok((await c(d.url)).status === 200, "the build's own client can see it (it's on their variations)");
    await db.job.update({ where: { id: job.id }, data: { clientId: null } });
    ok((await c(d.url)).status === 403, "another client can't");
    await db.job.update({ where: { id: job.id }, data: { clientId: made.client.id } });

    // On its labels and paperwork
    const pk = await (await m(L)).json();
    ok(pk.label.artworkUrl === d.url && pk.label.ownLogo === true, "it's on the scenery labels");
    await db.storedPiece.create({ data: { entityId: made.entity.id, jobId: job.id, name: "Flat", quantity: 1 } });
    const st = await (await m(`/api/spaces/project-logo-test/storage?jobId=${job.id}`)).json();
    ok(st.pieces?.[0]?.job?.logoUrl === d.url, "it's on the pieces' QR labels");
    const pack = await (await m(`/api/jobs/${job.id}/collection-pack`)).json();
    ok(pack.projectLogoUrl === d.url && !("files" in pack), "it's on the collection pack");
    const v = await db.jobVariation.create({ data: { jobId: job.id, number: 1, title: "Extra flat" } });
    const vd = await (await a(`/api/jobs/${job.id}/variations/${v.id}`)).json();
    ok(vd.projectLogoUrl === d.url, "it's on the build's variations");
    const q = await db.quote.create({ data: { number: "Q-2099-972", title: "Project logo test quote", entityId: made.entity.id, jobId: job.id } });
    const qd = await (await a(`/api/quotes/${q.id}`)).json();
    ok(projectLogoUrl(qd.job) === d.url, "it's on the build's quotes");

    // Removing it goes back to the production's
    ok((await m(`${L}/artwork`, { method: "DELETE" })).status === 200, "PSG staff remove it");
    d = await (await m(`${L}/logo`)).json();
    ok(d.own === false && d.url === made.prod.logoUrl, "…and the production's logo is used again");
  } finally {
    if (made.oldClientId !== undefined) await db.user.update({ where: { id: client.id }, data: { clientId: made.oldClientId } }).catch(() => {});
    if (made.entity) {
      await db.quote.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
      await db.storedPiece.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
      await db.job.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
      await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    }
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client.id } }).catch(() => {});
  }
});

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
