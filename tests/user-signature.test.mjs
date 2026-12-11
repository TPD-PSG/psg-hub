import { BASE, run } from "./lib.mjs";

// My Profile › My signature (11 Dec 2026): each person's own saved signature. Only your own can be read,
// set or removed; only a PNG picture is taken.
export default () => run("user-signature", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const put = (who, png) => who("/api/me/signature", { method: "PUT", body: JSON.stringify({ png }) });
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  try {
    ok([401, 307].includes((await fetch(`${BASE}/api/me/signature`, { redirect: "manual" })).status), "signed out: nothing (sent to sign in)");
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    ok((await json(await m("/api/me/signature"))).png === null, "no saved signature to start with");
    ok((await put(m, "data:image/svg+xml;base64,PHN2Zz4=")).status === 400 && (await put(m, "hello")).status === 400, "only a PNG picture is taken");
    ok((await put(m, "data:image/png;base64," + "A".repeat(500_000))).status === 400, "not a huge one");
    ok((await put(m, png)).status === 200 && (await json(await m("/api/me/signature"))).png === png, "a member saves theirs and gets it back");
    ok((await json(await a("/api/me/signature"))).png === null && (await json(await f("/api/me/signature"))).png === null, "nobody else sees it");
    ok((await put(f, png)).status === 200, "freelancers can keep one too");
    ok((await m("/api/me/signature", { method: "DELETE" })).status === 200 && (await json(await m("/api/me/signature"))).png === null && (await json(await f("/api/me/signature"))).png === png, "removing yours leaves everyone else's");
  } finally {
    const ids = (await db.user.findMany({ where: { email: { in: [free.email, member.email, admin.email] } }, select: { id: true } })).map(u => u.id);
    await db.userSignature.deleteMany({ where: { userId: { in: ids } } }).catch(() => {});
  }
});
