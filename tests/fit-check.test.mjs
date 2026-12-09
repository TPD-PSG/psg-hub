import { run } from "./lib.mjs";
import { NEED_FIELDS, NEED_GROUPS, parseNeeds, needsSet, NeedsInputError } from "../lib/fitCheckCore.ts";

// Venue fit check part 1 (9 Dec 2026): a show's tour needs, kept on the production in mm / kg.
// Uses its own test show, removed at the end.
export default () => run("fit-check", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const throws = fn => { try { fn(); return false; } catch (e) { return e instanceof NeedsInputError; } };

  // ── The rules ───────────────────────────────────────────────────────────
  const keys = NEED_FIELDS.map(f => f.key);
  ok(new Set(keys).size === keys.length && keys.length === 15, "15 needs, none listed twice");
  ok(["Stage", "Flying", "Get-in", "Trucks"].every(t => NEED_GROUPS.some(g => g.title === t)), "needs are grouped: stage, flying, get-in, trucks");
  const n = parseNeeds({ prosWidthMm: 9000, trucks: 3, truckWeightKg: 26000, notes: "  Needs a level dock  " });
  ok(n.prosWidthMm === 9000 && n.trucks === 3 && n.truckWeightKg === 26000 && n.stageDepthMm === null && n.notes === "Needs a level dock", "saving keeps what's given, clears the rest and tidies the notes");
  ok(throws(() => parseNeeds({ prosWidthMm: 9.5 })) && throws(() => parseNeeds({ trucks: -1 })), "sizes are whole millimetres and never negative");
  ok(throws(() => parseNeeds({ notes: "x".repeat(2001) })) && throws(() => parseNeeds({ notes: 5 })), "notes are text with a limit");
  ok(needsSet(n) === 3 && needsSet(null) === 0, "the panel counts how many needs are set");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const prod = await db.production.create({ data: { name: "Fit Check Test Show", type: "tour", isTour: true } });
  const url = `/api/productions/${prod.id}/fit-needs`;
  try {
    await db.productionTeam.createMany({ data: [member, freelancer, client].map(u => ({ productionId: prod.id, userId: u.id })) });
    const a = await login(admin.email), m = await login(member.email), f = await login(freelancer.email), c = await login(client.email);
    const put = (as, body) => as(url, { method: "PUT", body: JSON.stringify(body) });

    let d = await json(await a(url));
    ok(d.needs === null && d.canEdit === true, "a new show has no needs yet; staff can add them");
    let r = await put(m, { stageWidthMm: 12000, prosWidthMm: 9000, prosHeightMm: 7000, pieceWidthMm: 2400, pieceHeightMm: 3600, trucks: 2, truckLengthMm: 13600, notes: "Floor must take screws" });
    d = await json(r);
    ok(r.status === 200 && d.needs.prosWidthMm === 9000 && d.needs.trucks === 2 && d.needs.notes === "Floor must take screws", "staff on the show save its needs");
    const row = await db.productionFitNeeds.findUnique({ where: { productionId: prod.id } });
    ok(row?.updatedById === member.id, "the Hub keeps who changed them last");
    r = await put(m, { prosWidthMm: 9500 });
    d = await json(r);
    ok(d.needs.prosWidthMm === 9500 && d.needs.trucks === null && d.needs.notes === null, "saving again replaces every need");
    ok((await put(m, { prosWidthMm: "nine" })).status === 400, "nonsense sizes are refused with a reason");

    const fd = await f(url);
    ok(fd.status !== 200 || (await json(fd)).canEdit === false, "a freelancer can't edit them");
    ok((await put(f, { prosWidthMm: 1 })).status === 403 && (await put(c, { prosWidthMm: 1 })).status === 403, "freelancers and clients can't change them");
    const other = await db.production.create({ data: { name: "Fit Check Other Show", type: "tour" } });
    try {
      ok((await put(m, {})).status === 200 && [403, 404].includes((await m(`/api/productions/${other.id}/fit-needs`)).status) || member.allProductions, "staff can't see another team's show unless they see every show");
    } finally { await db.production.delete({ where: { id: other.id } }); }
    ok((await db.productionFitNeeds.findUnique({ where: { productionId: prod.id } })).prosWidthMm === null, "an empty save clears them");
  } finally {
    await db.production.delete({ where: { id: prod.id } });
    ok(!(await db.productionFitNeeds.findUnique({ where: { productionId: prod.id } })), "deleting a show deletes its needs");
  }
});
