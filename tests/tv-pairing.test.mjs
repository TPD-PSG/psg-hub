import { run } from "./lib.mjs";

// Linking a TV by a short code (18 Dec 2026, "make the links easier to type"): the TV opens hub…/tv, shows
// a code; someone who looks after the screen types it in the Hub; only that TV is then sent the screen link.
export default () => run("tv-pairing", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { codeFrom, tidyCode, validCode, showCode, PAIR_ALPHABET } = await import("../lib/tvPairingCore.ts");
  ok(!/[0O1IL2Z5S8BG]/.test(PAIR_ALPHABET), "codes leave out letters and numbers that look alike");
  ok(codeFrom(new Uint8Array([0, 1, 2, 3, 4, 5])).length === 6 && showCode("ACD347") === "ACD 347", "codes are 6 long, shown in two threes");
  ok(tidyCode(" acd-347 ") === "ACD347" && validCode("ACD347") && !validCode("ACD34") && !validCode("ACD340"), "what's typed is tidied (lower case, spaces, dashes) and checked");

  const [, , member, admin] = users;
  const a = await login(admin.email), m = await login(member.email);
  const screen = await db.tvScreen.create({ data: { name: "ZZ Pair screen", place: "yard", token: "tv_" + "Z".repeat(32) } });
  const made = [];
  try {
    const first = await anon("/tv");
    const at = first.headers.get("location") ?? "";
    const page = /[?&]d=/.test(at) ? await (await anon(at.replace(/^https?:\/\/[^/]+/, ""))).text() : "";
    ok(first.status === 307 && /The code changes every 15 minutes/.test(page) && /<meta http-equiv="refresh" content="5"/i.test(page), "hub…/tv opens without signing in, with the code in the page itself and a plain reload (old TV browsers)");
    let r = await anon("/api/tv/pair", { method: "POST" });
    const p = await r.json();
    made.push(p.code);
    ok(r.status === 200 && validCode(p.code) && p.device.length === 32, "a TV gets a code and its own secret");
    ok((await (await anon(`/api/tv/pair?device=${p.device}`)).json()).waiting === true, "until it's typed in, the TV keeps waiting");
    ok((await anon(`/api/tv-screens/${screen.id}/pair`, { method: "POST", body: JSON.stringify({ code: p.code }) })).status !== 200, "typing a code needs a sign-in");
    ok((await m(`/api/tv-screens/${screen.id}/pair`, { method: "POST", body: JSON.stringify({ code: p.code }) })).status === 404, "only admins or the screen's named people can link it");
    ok((await a(`/api/tv-screens/${screen.id}/pair`, { method: "POST", body: JSON.stringify({ code: "ACD 349" === p.code ? "ACD 347" : "ACD 349" }) })).status === 404, "a code no TV is showing is refused");
    r = await a(`/api/tv-screens/${screen.id}/pair`, { method: "POST", body: JSON.stringify({ code: showCode(p.code).toLowerCase() }) });
    ok(r.status === 200, "an admin links it by typing the code (any case, with the space)");
    ok((await (await anon("/api/tv/pair?device=" + "x".repeat(32))).json()).gone === true, "another device can't collect the link");
    const got = await (await anon(`/api/tv/pair?device=${p.device}`)).json();
    ok(got.token === screen.token, "the TV is sent its screen's link");
    ok((await (await anon(`/api/tv/pair?device=${p.device}`)).json()).gone === true && !(await db.tvPairing.findUnique({ where: { code: p.code } })), "the code is used up once collected");
    await db.tvScreen.update({ where: { id: screen.id }, data: { managerIds: JSON.stringify([member.id]) } });
    const p2 = await (await anon("/api/tv/pair", { method: "POST" })).json();
    made.push(p2.code);
    ok((await m(`/api/tv-screens/${screen.id}/pair`, { method: "POST", body: JSON.stringify({ code: p2.code }) })).status === 200, "a person named on the screen can link a TV too");
    await db.tvScreen.update({ where: { id: screen.id }, data: { active: false } });
    ok((await (await anon(`/api/tv/pair?device=${p2.device}`)).json()).waiting === true, "a switched-off screen's link isn't handed out");
  } finally {
    await db.tvPairing.deleteMany({ where: { OR: [{ code: { in: made } }, { screenId: screen.id }] } }).catch(() => {});
    await db.tvScreen.delete({ where: { id: screen.id } }).catch(() => {});
  }
});
