import { BASE, run } from "./lib.mjs";
import { DEFAULT_TEMPLATES, fillTemplate, gapsIn, letterProblems, periodText, unknownFields } from "../lib/hsCdmCore.ts";

// CDM appointment letters (13 Dec 2026): on a show's H&S pack, drafted from the wording for their kind,
// sent to the other party to sign on a link (no login), then countersigned by a director. Never emails a
// real address (example.test). Own test data ("ZZ CDM"), removed at the end.
export default () => run("hs-cdm-letters", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const pub = (code, method = "GET", body) => fetch(`${BASE}/api/cdm/${code}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const SIG = `data:image/png;base64,${"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==".repeat(3)}`;

  // ── The wording ──
  ok(Object.values(DEFAULT_TEMPLATES).every(t => unknownFields(t).length === 0 && t.includes("{{company}}") && t.includes("{{scope}}")), "the Hub's four letters use only known placeholders");
  ok(DEFAULT_TEMPLATES.pc.includes("regulation 5(1)(b)") && DEFAULT_TEMPLATES.pd.includes("regulation 5(1)(a)") && DEFAULT_TEMPLATES.contractor.includes("regulation 15") && DEFAULT_TEMPLATES.designer.includes("regulation 9"), "each letter quotes its CDM 2015 regulation");
  const f = fillTemplate("{{client}} appoints {{company}} for {{scope}} {{nope}}", { client: "ZZ Producer", company: "PSG", scope: "" });
  ok(f.startsWith("ZZ Producer appoints PSG for [the work it covers]") && f.endsWith("{{nope}}") && gapsIn(f).length === 1, "placeholders are filled; an empty one is left as a [gap]");
  ok(periodText(new Date("2027-03-01T12:00:00Z"), new Date("2027-06-30T12:00:00Z")) === "1 March 2027 to 30 June 2027" && periodText(null, null) === "", "the period reads in words");
  ok(letterProblems({ partyName: "A", partyEmail: "a@b.test", scope: "Get-in", body: "x".repeat(300) }).length === 0 && letterProblems({ partyName: "A", partyEmail: "nope", scope: "", body: "[the work it covers] " + "x".repeat(300) }).length === 3, "a letter needs an email, the work and no gaps");

  const m = await login(member.email), a = await login(admin.email), c = await login(client.email);
  const made = {};
  try {
    const clientRow = await db.client.create({ data: { name: "ZZ CDM Producer Ltd", type: "producer" } });
    made.client = clientRow;
    made.prod = await db.production.create({ data: { name: "ZZ CDM Show", type: "musical", venue: "ZZ CDM Theatre", bdClientId: clientRow.id, startDate: new Date("2027-03-01T12:00:00Z"), endDate: new Date("2027-06-30T12:00:00Z") } });
    const pid = made.prod.id;
    const memberId = (await db.user.findUnique({ where: { email: member.email } })).id;
    await db.productionTeam.create({ data: { productionId: pid, userId: memberId } });
    const packId = (await json(await send(m, "/api/hs/show-packs", "POST", { productionId: pid }))).id;
    ok(!!packId, "the show has an H&S pack");

    // ── Drafting ──
    ok((await send(c, `/api/hs/show-packs/${packId}/cdm`, "POST", { kind: "pc" })).status === 403, "client logins can't make letters");
    let r = await send(m, `/api/hs/show-packs/${packId}/cdm`, "POST", { kind: "pc", partyContact: "ZZ Pat Producer", partyEmail: "pat@example.test", scope: "The get-in, fit-up and get-out at each venue." });
    const pc = await json(r);
    ok(r.status === 201 && pc.partyName === "ZZ CDM Producer Ltd" && pc.status === "draft", "a principal contractor letter names the production's client");
    ok(pc.body.includes("ZZ CDM Producer Ltd appoints") && pc.body.includes("ZZ CDM Show") && pc.body.includes("ZZ CDM Theatre") && pc.body.includes("1 March 2027 to 30 June 2027") && pc.body.includes("Dear ZZ Pat Producer"), "the letter is filled in: client, production, venue, the production's dates, contact");
    ok(pc.problems.length === 0, "and is ready to send");
    r = await send(m, `/api/hs/show-packs/${packId}/cdm`, "POST", { kind: "contractor", partyName: "ZZ CDM Rigging Ltd", partyEmail: "rig@example.test" });
    const con = await json(r);
    ok(r.status === 201 && con.body.includes("appoints ZZ CDM Rigging Ltd as a contractor") && con.body.includes("Client: ZZ CDM Producer Ltd") && con.problems.some(p => p.includes("work")), "a contractor letter: the client named, the missing work flagged");
    ok((await send(m, `/api/hs/cdm-letters/${con.id}/action`, "POST", { action: "send" })).status === 400, "it can't be sent with gaps");
    r = await send(m, `/api/hs/cdm-letters/${con.id}`, "PATCH", { scope: "Flying", body: con.body.replace("[the work it covers]", "Flying the set") });
    ok(r.status === 200 && (await json(r)).problems.length === 0, "filled in, it's ready");

    // ── Sending and signing ──
    r = await send(m, `/api/hs/cdm-letters/${pc.id}/action`, "POST", { action: "send", message: "ZZ please sign" });
    const sent = await json(r);
    ok(r.status === 200 && sent.link?.includes("/cdm/") && sent.emailed === false, "sending makes a link (example.test is never emailed)");
    const code = sent.link.split("/cdm/")[1];
    ok((await send(m, `/api/hs/cdm-letters/${pc.id}`, "PATCH", { scope: "x" })).status === 409, "a sent letter can't be changed without taking it back");
    let v = await json(await pub(code));
    ok(v.partyName === "ZZ CDM Producer Ltd" && v.title.includes("principal contractor") && v.status === "sent" && v.partyEmail === undefined && v.code === undefined, "the link shows the letter without a login, and nothing private");
    ok((await pub(code, "POST", { agree: true, name: "Z", signature: SIG })).status === 400 && (await pub(code, "POST", { agree: false, name: "ZZ Pat", signature: SIG })).status === 400 && (await pub(code, "POST", { agree: true, name: "ZZ Pat", signature: "nope" })).status === 400, "signing needs the tick, a name and a signature");
    ok((await send(a, `/api/hs/cdm-letters/${pc.id}/action`, "POST", { action: "countersign", signature: SIG })).status === 409, "we can't countersign before they sign");
    r = await pub(code, "POST", { agree: true, name: "ZZ Pat Producer", position: "Producer", signature: SIG });
    ok(r.status === 200 && (await pub(code, "POST", { agree: true, name: "ZZ Pat Producer", signature: SIG })).status === 409, "they sign once");
    const after = await db.hsCdmLetter.findUnique({ where: { id: pc.id } });
    ok(after.status === "party_signed" && after.partySignedName === "ZZ Pat Producer" && after.partyPosition === "Producer" && !!after.partySignedAt, "their name, position, signature and time are kept");
    ok(!!(await db.notification.findFirst({ where: { userId: memberId, title: { contains: "ZZ CDM Show: ZZ CDM Producer Ltd signed" } } })), "the sender (and the directors) are told");
    const page = await json(await a("/api/hs/show-packs"));
    ok(page.cdmWaiting?.some(l => l.id === pc.id && l.status === "party_signed" && l.show === "ZZ CDM Show"), "Show RAMS and CPPs lists it as waiting to countersign");

    // ── Countersigning ──
    ok((await send(m, `/api/hs/cdm-letters/${pc.id}/action`, "POST", { action: "countersign", signature: SIG })).status === 403, "only a director countersigns");
    r = await send(a, `/api/hs/cdm-letters/${pc.id}/action`, "POST", { action: "countersign", signature: SIG });
    ok(r.status === 200 && (await db.hsCdmLetter.findUnique({ where: { id: pc.id } })).status === "signed", "a director countersigns");
    v = await json(await pub(code));
    ok(v.status === "signed" && !!v.psgAt, "the link shows it's signed by both");
    ok((await send(m, `/api/hs/cdm-letters/${pc.id}/action`, "POST", { action: "take_back" })).status === 409 && (await send(m, `/api/hs/cdm-letters/${pc.id}`, "DELETE")).status === 409, "a letter signed by both is kept as it is");
    const pdf = await json(await m(`/api/hs/cdm-letters/${pc.id}/pdf`));
    ok(pdf.partySignedName === "ZZ Pat Producer" && pdf.psgSignature === SIG && pdf.company, "the PDF has both signatures");

    // ── Taking back ──
    const s2 = await json(await send(m, `/api/hs/cdm-letters/${con.id}/action`, "POST", { action: "send" }));
    const code2 = s2.link.split("/cdm/")[1];
    ok((await send(m, `/api/hs/cdm-letters/${con.id}/action`, "POST", { action: "take_back" })).status === 200 && (await pub(code2)).status === 404, "taken back to edit, the old link stops working");

    // ── Wording ──
    ok((await send(m, "/api/hs/cdm-templates", "PUT", { kind: "pc", body: DEFAULT_TEMPLATES.pc })).status === 403, "members who aren't H&S leads can't change the wording");
    ok((await send(a, "/api/hs/cdm-templates", "PUT", { kind: "pc", body: `${DEFAULT_TEMPLATES.pc} {{bogus}}` })).status === 400, "an unknown placeholder is refused");
    r = await send(a, "/api/hs/cdm-templates", "PUT", { kind: "designer", body: `ZZ CDM wording for {{party}}. ${"Words. ".repeat(40)}` });
    const t = await json(await a("/api/hs/cdm-templates"));
    ok(r.status === 200 && t.designer.custom && t.designer.body.startsWith("ZZ CDM wording") && !t.pc.custom, "admins change a letter's wording");
    const des = await json(await send(m, `/api/hs/show-packs/${packId}/cdm`, "POST", { kind: "designer", partyName: "ZZ CDM Designs", partyEmail: "d@example.test", scope: "Set" }));
    ok(des.body.startsWith("ZZ CDM wording for ZZ CDM Designs."), "new letters use it");
    await send(a, "/api/hs/cdm-templates", "PUT", { kind: "designer", body: "" });
    ok(!(await json(await a("/api/hs/cdm-templates"))).designer.custom, "and the Hub's own wording can be put back");
  } catch (e) {
    results.push(`FAIL  hs-cdm-letters crashed: ${e.message || String(e).slice(0, 300)}`);
  } finally {
    await db.hsCdmTemplate.deleteMany({ where: { body: { startsWith: "ZZ CDM" } } }).catch(() => {});
    await db.notification.deleteMany({ where: { title: { contains: "ZZ CDM" } } }).catch(() => {});
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client.id } }).catch(() => {});
  }
});
