import { run } from "./lib.mjs";
import { costDraft, draftPrompt } from "../lib/voiceQuote.ts";

// Voice quote (roadmap idea from TWS, 2 Dec 2026): costing Claude's draft from the workshop's own
// numbers, and the draft endpoint's checks. Never calls Claude (only requests it refuses first).
export default () => run("voice-quote", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const made = { quote: null };
  try {
    // ── Costing ──────────────────────────────────────────────────────────────
    const refs = {
      stock: [{ id: 1, name: "Plywood 18mm 8x4", unit: "sheet", unitCost: 40 }, { id: 2, name: "Pine 3x1", unit: "length", unitCost: null }],
      labour: [{ id: 7, name: "Carpenter", dayRate: 200 }, { id: 8, name: "Scenic artist", dayRate: null }],
      dayRate: 180, markupPct: 25,
    };
    const draft = { assumptions: ["Assumed 4 flats"], items: [{ name: "Truck 1", lines: [
      { kind: "material", description: "18mm ply skins", quantity: 4, unit: "each", stockItemId: 1, labourTypeId: null, estimatedUnitCost: 99 },
      { kind: "material", description: "3x1 framing", quantity: 12, unit: "length", stockItemId: 2, labourTypeId: null, estimatedUnitCost: 3.5 },
      { kind: "material", description: "Castors", quantity: 8, unit: "each", stockItemId: null, labourTypeId: null, estimatedUnitCost: null },
      { kind: "labour", description: "build the flats", quantity: 2, unit: "days", stockItemId: null, labourTypeId: 7, estimatedUnitCost: null },
      { kind: "labour", description: "brick texture", quantity: 6, unit: "hours", stockItemId: null, labourTypeId: 8, estimatedUnitCost: null },
      { kind: "material", description: "  ", quantity: 1, unit: null, stockItemId: null, labourTypeId: null, estimatedUnitCost: null },
    ] }] };
    const out = costDraft(draft, refs);
    const [ply, pine, castors, carp, scenic] = out.lines;
    ok(out.lines.length === 5 && out.lines.every(l => l.section === "Truck 1"), "each piece becomes an item; blank lines are dropped");
    ok(ply.unitCost === 40 && ply.unit === "sheet" && ply.unitPrice === 50 && !ply.estimated, "a stock match is costed at stock cost, in the stock's unit, plus markup");
    ok(pine.unitCost === 3.5 && pine.estimated, "a stock item with no cost falls back to Claude's estimate, marked as an estimate");
    ok(castors.unitCost === 0 && castors.unitPrice === 0, "with no stock cost and no estimate it's left at £0");
    ok(carp.unitCost === 200 && carp.unit === "day" && carp.description === "Carpenter: build the flats", "labour uses the labour type's day rate and says which trade");
    ok(scenic.unitCost === 22.5 && scenic.unit === "hours", "hours are a day rate ÷ 8, falling back to the standard workshop day rate");
    ok(out.notes.some(n => /1 material line is priced from Claude's estimate/.test(n)) && out.notes.some(n => /1 line has no cost yet/.test(n)) && out.assumptions[0] === "Assumed 4 flats", "notes say what to check");
    ok(costDraft({ items: [{ name: "", lines: [{ kind: "labour", description: "fit up", quantity: -3, unit: null, stockItemId: null, labourTypeId: 999, estimatedUnitCost: null }] }], assumptions: [] }, { ...refs, dayRate: null }).lines[0].unitCost === 0, "odd quantities and unknown labour types don't break it");
    const p = draftPrompt("Truck one, four flats", refs.stock, refs.labour);
    ok(p.content[0].text.includes("1 | Plywood 18mm 8x4 | sheet") && p.content[0].text.includes("7 | Carpenter") && !p.content[0].text.includes("200"), "Claude gets the stock and labour names, not the rates");

    // ── The endpoint's checks ────────────────────────────────────────────────
    made.quote = await db.quote.create({ data: { number: "Q-2099-971", title: "Voice test quote", jobType: "workshop" } });
    const m = await login(member.email), a = await login(admin.email), c = await login(client.email);
    const post = (who, body) => who(`/api/quotes/${made.quote.id}/voice-draft`, { method: "POST", body: JSON.stringify(body) });
    ok((await post(a, { transcript: "too short" })).status === 400, "a walkthrough that's too short is refused before Claude is asked");
    ok((await post(a, { transcript: "x".repeat(20001) })).status === 400, "…and one that's too long");
    ok((await post(m, { transcript: "Truck one has four panelled flats in ply" })).status === 403, "staff without quoting (Business Dev) access can't use it");
    ok([401, 403].includes((await post(c, { transcript: "Truck one has four panelled flats in ply" })).status), "clients can't use it");
    ok((await a(`/api/quotes/99999999/voice-draft`, { method: "POST", body: JSON.stringify({ transcript: "x" }) })).status >= 400, "an unknown quote is refused");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.quote) await db.quote.delete({ where: { id: made.quote.id } }).catch(() => {});
  }
});
