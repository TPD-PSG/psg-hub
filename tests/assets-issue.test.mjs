import { run } from "./lib.mjs";
import { isLaptopOrPhone, parseSigning, holderText } from "../lib/assetIssueCore.ts";

// Assets, stage 3 (15 Dec 2026): issue and return. Issue to a person (they sign there and then, or
// later in My kit, under the use policy version in force), hand it on, return it with its condition.
// Done when: every laptop and phone shows who has it.
const SIG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

export default () => run("assets-issue", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const made = { psg: null, settings: null, before: null };
  try {
    // The rules
    ok(isLaptopOrPhone({ type: "it", name: "Dell Latitude 5440" }) && isLaptopOrPhone({ type: "it", name: "Work phone", make: "Apple", model: "iPhone 15" }) && !isLaptopOrPhone({ type: "it", name: "Office printer" }) && !isLaptopOrPhone({ type: "power_tool", name: "Phone holder drill" }), "laptops and phones are picked out of IT kit");
    let threw = ""; try { parseSigning({ signature: SIG, agreed: false }, true); } catch (e) { threw = e.message; }
    ok(/agree/.test(threw), "signing needs the I agree tick");
    threw = ""; try { parseSigning({ signature: "data:text/html;base64,AAAA", agreed: true }, true); } catch (e) { threw = e.message; }
    ok(/sign again/.test(threw), "only a drawn signature is taken");
    ok(holderText({ personName: "ZZ A", signedAt: null }) === "ZZ A (not signed yet)", "unsigned shows as not signed yet");

    made.before = new Set((await db.assetPolicy.findMany({ select: { id: true } })).map(p => p.id));
    made.settings = await db.icSettings.findUnique({ where: { id: 1 } });
    made.psg = await db.entity.create({ data: { name: "ZZ Issue PSG", shortName: "ZZIP" } });
    await db.icSettings.upsert({ where: { id: 1 }, update: { psgEntityId: made.psg.id }, create: { id: 1, psgEntityId: made.psg.id } });
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);
    const post = (who, url, body) => who(url, { method: "POST", body: JSON.stringify(body) });
    const mk = async body => (await (await post(m, "/api/assets", { entityId: made.psg.id, ...body })).json()).asset;

    // The policy: Claude's draft is version 1; an admin publishes changes
    let pol = await (await m("/api/assets/policy")).json();
    ok(pol.policy?.version >= 1 && /use policy/i.test(pol.policy.text) && pol.canEdit === false, "staff read the use policy; only admins change it");
    ok((await post(m, "/api/assets/policy", { text: pol.policy.text + "\n\nZZ extra." })).status === 403, "a member can't change the policy");
    ok((await f("/api/assets/policy")).status === 403 && (await c("/api/assets/policy")).status === 403, "freelancers and clients don't see Assets");
    const v0 = pol.policy.version;
    const pub = await post(a, "/api/assets/policy", { text: pol.policy.text + "\n\nZZ test clause." });
    pol = await pub.json();
    ok(pub.status === 201 && pol.policy.version === v0 + 1, "an admin's change is a new version");
    ok((await post(a, "/api/assets/policy", { text: pol.policy.text })).status === 400, "publishing with nothing changed is refused");

    // Laptop with no one named shows in the no-holder count
    const laptop = await mk({ type: "it", name: "ZZ Issue Latitude laptop", serial: "ZZSER1" });
    let list = await (await m(`/api/assets?company=${made.psg.id}&status=noHolder`)).json();
    ok(list.assets.some(x => x.id === laptop.id) && list.counts.noHolder >= 1, "a laptop in use with no one named is flagged");

    // Issue to a member who signs later
    ok((await post(f, `/api/assets/${laptop.id}/issue`, { userId: member.id })).status === 403, "a freelancer can't issue kit");
    ok((await post(m, `/api/assets/${laptop.id}/issue`, {})).status === 400, "issuing needs a person");
    let r = await post(a, `/api/assets/${laptop.id}/issue`, { userId: member.id, dueBack: "2027-06-30", notes: "With charger" });
    let j = await r.json();
    const open = j.issues?.[0];
    const memberRow = await db.user.findUnique({ where: { email: member.email }, select: { name: true, email: true } });
    ok(r.status === 201 && open?.personName === (memberRow.name || memberRow.email) && open.userId != null && !open.signedAt, "issued to a member, to sign for later");
    list = await (await m(`/api/assets?company=${made.psg.id}`)).json();
    const row = list.assets.find(x => x.id === laptop.id);
    ok(row?.issues?.[0]?.personName === open.personName, "the register shows who has it");
    ok(!(await (await m(`/api/assets?company=${made.psg.id}&status=noHolder`)).json()).assets.some(x => x.id === laptop.id), "and it's no longer flagged");
    ok((await (await m(`/api/assets?q=${encodeURIComponent(open.personName)}&company=${made.psg.id}`)).json()).assets.some(x => x.id === laptop.id), "searching by the person's name finds it");
    ok((await post(a, `/api/assets/${laptop.id}/issue`, { personName: "ZZ Someone" })).status === 400, "it can't be issued twice without handing on");

    // Waiting on you, then they sign in My kit
    const wait = async who => ((await (await who("/api/approvals")).json()).groups ?? []).find(g => g.key === "assetSign")?.items ?? [];
    ok((await wait(m)).some(i => i.text.includes(laptop.number)), "it's in their Waiting on you to sign for");
    let mine = await (await m("/api/assets/mine")).json();
    ok(mine.kit.some(k => k.id === open.id && !k.signedAt) && mine.policy.version === v0 + 1, "My kit shows it with the policy in force");
    ok((await post(a, `/api/asset-issues/${open.id}/sign`, { signature: SIG, agreed: true })).status === 400, "only the person it's issued to signs");
    ok((await post(m, `/api/asset-issues/${open.id}/sign`, { signature: SIG })).status === 400, "signing needs the agree tick");
    r = await post(m, `/api/asset-issues/${open.id}/sign`, { signature: SIG, agreed: true });
    mine = await r.json();
    const signed = mine.kit?.find(k => k.id === open.id);
    ok(r.status === 200 && !!signed?.signedAt && signed.policy?.version === v0 + 1, "they sign under the current policy version");
    ok(!(await wait(m)).some(i => i.text.includes(laptop.number)), "and it leaves Waiting on you");
    const sigImg = await m(`/api/asset-issues/${open.id}/signature`);
    ok(sigImg.status === 200 && sigImg.headers.get("content-type") === "image/png", "the signature opens");

    // Hand on to someone not on the Hub, signed there and then
    r = await post(m, `/api/assets/${laptop.id}/issue`, { personName: "ZZ Visiting Tech", handOn: true, signature: SIG, agreed: true });
    j = await r.json();
    ok(r.status === 201 && j.issues[0].personName === "ZZ Visiting Tech" && !!j.issues[0].signedAt && j.issues[1].returnedAt, "handed on: the last person's issue closes, the new one is signed on screen");
    ok((await (await m("/api/assets/mine")).json()).kit.every(k => k.id !== open.id), "it's gone from the first person's kit");

    // Return
    ok((await post(m, `/api/assets/${laptop.id}/return`, { condition: "damaged" })).status === 400, "damaged needs to say what's wrong");
    r = await post(m, `/api/assets/${laptop.id}/return`, { condition: "damaged", notes: "ZZ cracked screen" });
    j = await r.json();
    ok(r.status === 200 && j.asset.status === "repair" && j.issues.every(i => i.returnedAt), "returned damaged: goes to In repair, no one has it");
    ok((await post(m, `/api/assets/${laptop.id}/return`, {})).status === 400, "it can't be returned twice");
    const view = await (await m(`/api/assets/${laptop.id}`)).json();
    ok(["Issued to", "signed for it under use policy", "Returned by ZZ Visiting Tech: damaged"].every(t => view.events.some(e => e.text.includes(t))), "issue, signing and return are in its history");

    // Lost kit can't be issued
    const phone = await mk({ type: "it", name: "ZZ Issue iPhone", status: "lost" });
    ok((await post(m, `/api/assets/${phone.id}/issue`, { personName: "ZZ B" })).status === 400, "lost or stolen kit can't be issued");

  } finally {
    if (made.psg) {
      await db.asset.deleteMany({ where: { entityId: made.psg.id } });
      await db.icSettings.update({ where: { id: 1 }, data: { psgEntityId: made.settings?.psgEntityId ?? null } }).catch(() => {});
      await db.entity.delete({ where: { id: made.psg.id } }).catch(() => {});
    }
    // Put the policy back as it was: drop the versions this test added (v1 too if there was none)
    if (made.before) {
      const added = (await db.assetPolicy.findMany({ select: { id: true } })).map(p => p.id).filter(id => !made.before.has(id));
      if (added.length) await db.assetPolicy.deleteMany({ where: { id: { in: added } } });
    }
  }
});
