import { run } from "./lib.mjs";

// Assets, stage 2 (15 Dec 2026): checks. Each type has its checks; a new asset gets them; results with
// certificates set the next due date; the checks due list; overdue and failed checks go to the
// company's keepers (admins when none) in Waiting on you; the compliance register gets a summary.
// Done when: an overdue PAT shows on the list and in Waiting on you.
export default () => run("assets-checks", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const made = { psg: null, tws: null, settings: null, keepers: undefined };
  const ago = months => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() - months); return d.toISOString().slice(0, 10); };
  try {
    const core = await import("../lib/assetChecksCore.ts");
    const r = core.parseRecord({ passed: true, doneAt: "2026-01-31", doneBy: "ZZ PAT Ltd" }, 1, new Date("2026-03-01T00:00:00Z"));
    ok(r.nextDue.toISOString().startsWith("2026-02-28") && r.doneBy === "ZZ PAT Ltd", "a pass sets the next one due the interval later (month-end safe)");
    let threw = ""; try { core.parseRecord({ passed: false, doneAt: "2026-01-01" }, 12); } catch (e) { threw = e.message; }
    ok(/what failed/i.test(threw), "a fail must say what failed");
    threw = ""; try { core.parseRecord({ passed: true, doneAt: "2099-01-01" }, 12); } catch (e) { threw = e.message; }
    ok(/future/.test(threw), "a result can't be dated in the future");
    ok(core.keepersFor(5, { 5: [9] }, [1, 2]).join() === "9" && core.keepersFor(6, { 5: [9] }, [1, 2]).join() === "1,2", "keepers get a company's checks; with none named, the admins do");
    ok(core.checkName({ kind: "pat" }) === "PAT test" && core.checkName({ kind: "other", label: "Fume extraction" }) === "Fume extraction", "check names");

    made.settings = await db.icSettings.findUnique({ where: { id: 1 } });
    made.keepers = (await db.setting.findUnique({ where: { key: "assets.keepers" } }))?.value ?? null;
    made.psg = await db.entity.create({ data: { name: "ZZ Checks PSG", shortName: "ZZCP" } });
    made.tws = await db.entity.create({ data: { name: "ZZ Checks TWS", shortName: "ZZCT" } });
    await db.icSettings.upsert({ where: { id: 1 }, update: { psgEntityId: made.psg.id, twsEntityId: made.tws.id }, create: { id: 1, psgEntityId: made.psg.id, twsEntityId: made.tws.id } });
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email);

    // A new asset gets its type's checks
    const types = (await (await m("/api/assets/check-types")).json()).checks;
    const machineChecks = types.filter(t => t.type === "machine");
    const saw = (await (await m("/api/assets", { method: "POST", body: JSON.stringify({ entityId: made.tws.id, type: "machine", name: "ZZ Check bandsaw" }) })).json()).asset;
    let checks = (await (await m(`/api/assets/${saw.id}/checks`)).json()).checks;
    ok(checks.length === machineChecks.length && machineChecks.every(t => checks.some(c => c.kind === t.kind && c.intervalMonths === t.intervalMonths)), "a new asset gets its type's checks");
    ok(checks.every(c => c.status === "never"), "with no result yet each asks for its first record");

    // A PAT on a laptop, last done 13 months ago on a 12-month interval: overdue
    const laptop = (await (await m("/api/assets", { method: "POST", body: JSON.stringify({ entityId: made.psg.id, type: "other", name: "ZZ Check laptop", location: "ZZ Office" }) })).json()).asset;
    let res = await m(`/api/assets/${laptop.id}/checks`, { method: "POST", body: JSON.stringify({ kind: "pat", intervalMonths: 12 }) });
    checks = (await res.json()).checks;
    ok(res.status === 201 && checks.length === 1 && checks[0].kind === "pat", "staff add a PAT test to an asset");
    ok((await m(`/api/assets/${laptop.id}/checks`, { method: "POST", body: JSON.stringify({ kind: "pat", intervalMonths: 12 }) })).status === 400, "not the same check twice");
    const pat = checks[0];
    ok((await f(`/api/asset-checks/${pat.id}/records`, { method: "POST", body: JSON.stringify({ passed: true, doneAt: ago(13) }) })).status === 403, "a freelancer can't log checks");
    const PDF = "data:application/pdf;base64,JVBERi0xLjQKJcTl8uXrCg==";
    res = await m(`/api/asset-checks/${pat.id}/records`, { method: "POST", body: JSON.stringify({ passed: true, doneAt: ago(13), doneBy: "ZZ PAT Ltd", certificate: { name: "pat.pdf", dataUrl: PDF } }) });
    checks = (await res.json()).checks;
    ok(res.status === 201 && checks[0].status === "overdue" && checks[0].records[0].certName === "pat.pdf", "logged 13 months ago on a 12-month PAT: overdue, with its certificate");
    const cert = await m(`/api/asset-check-records/${checks[0].records[0].id}`);
    ok(cert.status === 200 && cert.headers.get("content-type") === "application/pdf", "the certificate opens");

    // On the checks due list
    let due = await (await m(`/api/assets/checks?company=${made.psg.id}`)).json();
    const line = due.lines.find(l => l.checkId === pat.id);
    ok(line?.status === "overdue" && line.number === laptop.number && line.name === "PAT test", "the overdue PAT shows on the checks due list");
    ok(due.lines.every(l => l.entityId === made.psg.id), "the list filters by company");

    // In Waiting on you: admins while no keeper is named, then the named keeper only
    await db.setting.deleteMany({ where: { key: "assets.keepers" } });
    const inWaiting = async who => ((await (await who("/api/approvals")).json()).groups ?? []).find(g => g.key === "assetChecks")?.items.some(i => i.href.endsWith(`/assets/${laptop.number}`) && /PAT test overdue/.test(i.text));
    ok(await inWaiting(a), "with no keeper named, an admin sees the overdue PAT in Waiting on you");
    ok(!(await inWaiting(m)), "a staff member who isn't a keeper doesn't");
    ok((await m("/api/assets/keepers", { method: "PUT", body: JSON.stringify({ keepers: { [made.psg.id]: [member.id] } }) })).status === 403, "only an admin names keepers");
    res = await a("/api/assets/keepers", { method: "PUT", body: JSON.stringify({ keepers: { [made.psg.id]: [member.id] } }) });
    ok(res.status === 200 && (await res.json()).keepers[made.psg.id]?.includes(member.id), "an admin names a keeper for the company");
    ok(await inWaiting(m), "the keeper now sees the overdue PAT in Waiting on you");
    ok(!(await inWaiting(a)), "and it's off the admins' list");

    // A pass puts it back in date; a fail says don't use it
    checks = (await (await m(`/api/asset-checks/${pat.id}/records`, { method: "POST", body: JSON.stringify({ passed: true, doneAt: ago(0), doneBy: "ZZ PAT Ltd" }) })).json()).checks;
    ok(checks[0].status === "ok" && !(await inWaiting(m)), "a new pass puts it in date and off Waiting on you");
    const guard = (await (await m(`/api/assets/${saw.id}/checks`)).json()).checks.find(c => c.kind === "guard") ?? null;
    if (guard) {
      checks = (await (await m(`/api/asset-checks/${guard.id}/records`, { method: "POST", body: JSON.stringify({ passed: false, doneAt: ago(0), notes: "Blade guard cracked" }) })).json()).checks;
      ok(checks.find(c => c.id === guard.id).status === "failed", "a failed guard check shows failed (don't use)");
    }

    // How often, and taking one off; the history
    checks = (await (await m(`/api/asset-checks/${pat.id}`, { method: "PATCH", body: JSON.stringify({ intervalMonths: 6 }) })).json()).checks;
    ok(checks[0].intervalMonths === 6, "how often can change");
    const ev = (await (await m(`/api/assets/${laptop.id}`)).json()).events;
    ok(ev.some(e => e.kind === "check" && /PAT test passed \(ZZ PAT Ltd\), certificate added/.test(e.text)), "results go in the asset's history");

    // The compliance register's summary
    const comp = await (await a("/api/compliance")).json();
    const row = (comp.assetChecks ?? []).find(x => x.entityId === made.psg.id);
    ok(row && row.total === 1 && row.ok === 1 && row.certs === 0, "the compliance register shows each company's asset checks");
    checks = (await (await m(`/api/asset-checks/${pat.id}`, { method: "PATCH", body: JSON.stringify({ archived: true }) })).json()).checks;
    ok(checks.length === 0, "a check can be taken off");
  } finally {
    const ids = [made.psg?.id, made.tws?.id].filter(Boolean);
    if (ids.length) {
      await db.asset.deleteMany({ where: { entityId: { in: ids } } });
      await db.icSettings.update({ where: { id: 1 }, data: { psgEntityId: made.settings?.psgEntityId ?? null, twsEntityId: made.settings?.twsEntityId ?? null } }).catch(() => {});
      await db.entity.deleteMany({ where: { id: { in: ids } } });
    }
    if (made.keepers === null) await db.setting.deleteMany({ where: { key: "assets.keepers" } });
    else if (made.keepers !== undefined) await db.setting.upsert({ where: { key: "assets.keepers" }, update: { value: made.keepers }, create: { key: "assets.keepers", value: made.keepers } });
  }
});
