import { run } from "./lib.mjs";

// TWS's own sign-in page (4 Dec 2026): /tws is open to everyone, shows TWS's name, logo and colour from
// its space, and goes to the TWS home. Anyone already signed in goes straight there.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
export default () => run("tws-login", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , , admin] = users;
  const had = await db.entity.findUnique({ where: { slug: "tws" } });
  let made = null;
  try {
    // With no TWS space yet, the page still works, with the default name
    if (!had) {
      let r = await anon("/tws");
      const html = await r.text();
      ok(r.status === 200 && html.includes("The Workshop Stoke") && html.includes("Sign in"), "works before TWS has a space (default name)");
      made = await db.entity.create({ data: { name: "TWS login test company", slug: "tws", shortName: "TWS", hasSpace: true, color: "#2a7f62", logoData: PNG, logoMime: "image/png" } });
    }
    const name = had?.name ?? "TWS login test company";
    let r = await anon("/tws");
    let html = await r.text();
    ok(r.status === 200, "open without signing in");
    ok(html.includes(name), "shows the company's name");
    if (made) ok(html.includes("data:image/png;base64,") && html.includes("#2a7f62"), "its logo and its colour");
    ok(/<title>Sign in · TWS<\/title>/.test(html), "tab says Sign in · TWS");
    ok(html.includes("/spaces/tws"), "signs in to the TWS home");
    r = await anon("/login");
    html = await r.text();
    ok(r.status === 200 && html.includes("psg-logo.png") && !html.includes(name), "the normal sign-in page is unchanged");
    const a = await login(admin.email);
    r = await a("/tws");
    ok(r.status === 307 && (r.headers.get("location") ?? "").endsWith("/spaces/tws"), "already signed in: straight to the TWS home");
  } finally {
    if (made) await db.entity.delete({ where: { id: made.id } });
  }
});
