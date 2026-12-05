import { run, BASE } from "./lib.mjs";
import { refKey, sameRef, sameSupplier, findDuplicate, rankMatches, overFlags, committedAfter, choiceRank, phaseFor, candidateText, hitRate, invoiceNet } from "../lib/invoiceMatchCore.ts";

// Invoice-to-budget matching (Dec 2026): Claude reads a supplier invoice and suggests the budget line
// and spend item; the rules check its picks (only real lines), put a PO number match first, warn
// about an invoice already filed and about pushing a spend item or line over. Filing it updates the
// spend item's gross and net cost and logs the choice. No Claude calls here: reading is left out.
export default () => run("invoice-matching", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  ok(refKey("PO 2026/004") === "2026004" && sameRef("PO-2026-004", "2026 004") && !sameRef("12", "12"), "PO numbers match whatever the spacing, punctuation or 'PO'; very short ones never do");
  ok(sameSupplier("White Light Ltd", "white light limited") && sameSupplier("The Flying Co", "Flying Co.") && sameSupplier("Stage Electrics", "Stage Electrics Bristol"), "supplier names match without Ltd, The and punctuation, or one inside the other");
  ok(!sameSupplier("ABC", "ABC Hire Partners") && !sameSupplier("White Light", "Black Light") && !sameSupplier(null, "x"), "but a short name isn't matched inside a longer one, and different names don't match");
  ok(invoiceNet({ net: 100, vat: 20, gross: 120 }) === 100 && invoiceNet({ net: null, vat: 20, gross: 120 }) === 100 && invoiceNet({ net: null, vat: null, gross: 50 }) === 50, "the net is the invoice's net, else gross less VAT, else the gross");

  const item = (expenseId, description, extra = {}) => ({ expenseId, description, supplier: null, poNumber: null, estimated: 0, committed: 0, spent: 0, invoiceNumbers: [], invoicedNet: 0, ...extra });
  const lines = [
    { lineId: 1, productionId: 9, productionName: "Hamlet", department: "Lighting", description: "Hire", nominalCode: "5010", allocation: 5000, net: 4000,
      items: [item(11, "Moving lights", { supplier: "White Light Ltd", poNumber: "PO-2026-004", estimated: 3000, committed: 2800, invoiceNumbers: ["INV-77"], invoicedNet: 1000 })] },
    { lineId: 2, productionId: 9, productionName: "Hamlet", department: "Set", description: "Build", nominalCode: null, allocation: 1000, net: 850, items: [item(21, "Timber", { supplier: "Timber Co", estimated: 900, committed: 850 })] },
    { lineId: 3, productionId: 8, productionName: "Oliver", department: "Lighting", description: "Hire", nominalCode: null, allocation: 2000, net: 0, items: [] },
  ];
  const facts = (f = {}) => ({ supplier: null, invoiceNumber: null, poNumber: null, issueDate: null, dueDate: null, net: 100, vat: 20, gross: 120, summary: null, showName: null, ...f });

  let s = rankMatches(facts({ poNumber: "PO 2026 004" }), lines, [{ lineId: 2, expenseId: 21, confidence: "high", reason: "Timber" }, { lineId: 1, expenseId: 11, confidence: "medium", reason: "Lights" }]);
  ok(s[0].expenseId === 11 && s[0].confidence === "high" && s[0].reasons[0].startsWith("PO number") && s[0].reasons.includes("Lights"), "an exact PO number match comes first, high, with Claude's reason added to it");
  ok(s.length === 2 && s[1].expenseId === 21, "Claude's other picks follow");
  s = rankMatches(facts(), lines, [{ lineId: 99, expenseId: null, confidence: "high", reason: "made up" }, { lineId: 3, expenseId: 11, confidence: "high", reason: "wrong item" }, { lineId: 3, expenseId: null, confidence: "medium", reason: "x" }]);
  ok(s.length === 1 && s[0].lineId === 3 && s[0].expenseId === null && s[0].confidence === "medium", "a line that isn't in the budgets is dropped; an item from another line becomes a new item on the line (and a duplicate pick merges)");
  s = rankMatches(facts({ supplier: "white light" }), lines, []);
  ok(s.length === 1 && s[0].expenseId === 11 && s[0].confidence === "medium", "with no picks, a spend item from the same supplier is suggested");
  ok(rankMatches(facts(), lines, []).length === 0, "and with nothing to go on, nothing is suggested");
  s = rankMatches(facts(), lines, [{ lineId: 3, expenseId: null, confidence: "low", reason: "a" }, { lineId: 2, expenseId: 21, confidence: "high", reason: "b" }, { lineId: 1, expenseId: null, confidence: "medium", reason: "c" }, { lineId: 1, expenseId: 11, confidence: "low", reason: "d" }]);
  ok(s.length === 3 && s.map(x => x.confidence).join() === "high,medium,low", "at most three, the surest first");
  ok(choiceRank(s, 2, 21) === 0 && choiceRank(s, 3, null) === 2 && choiceRank(s, 2, null) === -1, "which suggestion was taken: 0 the top one, -1 one picked by hand");

  ok(findDuplicate(facts({ invoiceNumber: "inv 77", supplier: "White Light" }), lines)?.expenseLabel === "Moving lights", "an invoice number already filed is spotted");
  ok(findDuplicate(facts({ invoiceNumber: "INV-77", supplier: "Someone Else Ltd" }), lines) === null && findDuplicate(facts({ invoiceNumber: "INV-78" }), lines) === null, "not when it's another supplier's number, or a different number");

  ok(committedAfter({ committed: 2800, invoicedNet: 1000 }, 500) === 2800 && committedAfter({ committed: 2800, invoicedNet: 2500 }, 500) === 3000 && committedAfter(null, 120) === 120, "net cost never drops below what's been invoiced; a new item's net is the invoice's");
  let f = overFlags(lines[0], lines[0].items[0], 2500);
  ok(f.length === 2 && f[0].includes("£500.00 over its PM budget") && f[1].includes("Lighting: Hire to 94%"), "filing it warns when it takes the spend item over its PM budget, and the line to 90%+");
  f = overFlags(lines[1], null, 200);
  ok(f.length === 1 && f[0].startsWith("Takes Set: Build over budget: £1,050.00"), "and when a new item takes the line over");
  ok(overFlags(lines[2], null, 100).length === 0 && overFlags(lines[0], lines[0].items[0], 100).length === 0, "nothing when it fits");
  ok(overFlags({ ...lines[1], net: 1200 }, null, 50)[0].includes("already over budget"), "a line already over says so, with what this adds");

  ok(phaseFor("2026-11-01", "2026-12-01", "2027-01-31") === "Capitalisation" && phaseFor("2026-12-05", "2026-12-01", "2027-01-31") === "running" && phaseFor("2027-02-10", "2026-12-01", "2027-01-31") === "closing" && phaseFor(null, null, null) === "Capitalisation", "a new spend item's phase follows the invoice date against the show's dates");
  const text = candidateText(lines);
  ok(text.includes("## Hamlet") && text.includes("LINE 1 | Lighting: Hire | nominal 5010") && text.includes("ITEM 11 | Moving lights | supplier White Light Ltd | PO PO-2026-004") && text.includes("invoices INV-77"), "Claude is shown each show's lines and spend items with their ids");
  ok(JSON.stringify(hitRate([{ topLineId: 1, chosenLineId: 1 }, { topLineId: 2, chosenLineId: 1 }, { topLineId: null, chosenLineId: 3 }])) === '{"right":1,"of":2}', "the tally counts the top suggestion right when its line was used");

  // ── Through the API (filing; reading needs Claude and isn't called) ────────
  const [free, , member, admin] = users;
  const a = await login(admin.email), m = await login(member.email), fr = await login(free.email);
  const PDF = new Blob(["%PDF-1.4\n% test invoice\n"], { type: "application/pdf" });
  const form = (who, url, fields, file = PDF) => {
    const fd = new FormData();
    if (file) fd.append("file", file, "invoice.pdf");
    for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
    return fetch(BASE + url, { method: "POST", body: fd, headers: { cookie: who.cookie } });
  };
  let pid = null, emptyPid = null;
  try {
    const p = await db.production.create({ data: { name: "IM test show", type: "tour", startDate: new Date("2026-12-01"), endDate: new Date("2027-01-31") } });
    pid = p.id;
    const empty = await db.production.create({ data: { name: "IM empty show", type: "tour" } });
    emptyPid = empty.id;
    await db.productionTeam.createMany({ data: [{ productionId: pid, userId: free.id }] });
    const light = await db.budgetLine.create({ data: { productionId: pid, department: "Lighting", description: "Hire", budgeted: 3000 } });
    const set = await db.budgetLine.create({ data: { productionId: pid, department: "Set", description: "Build", budgeted: 1000 } });
    const movers = await db.expense.create({ data: { budgetLineId: light.id, description: "Moving lights", supplier: "White Light Ltd", poNumber: "PO-2026-004", estimated: 2000, committed: 1500 } });
    const timber = await db.expense.create({ data: { budgetLineId: set.id, description: "Timber" } });

    ok((await form(fr, "/api/invoice-match/read", { productionId: pid })).status === 403 && (await form(fr, "/api/invoice-match/attach", { lineId: light.id, gross: 10 })).status === 403, "freelancers can't match invoices, even on their own show");
    ok((await form(m, "/api/invoice-match/read", { productionId: pid })).status === 403 && (await form(m, "/api/invoice-match/attach", { lineId: light.id, gross: 10 })).status === 403, "nor staff who aren't on the show");
    ok((await form(a, "/api/invoice-match/read", { productionId: pid }, new Blob(["x"], { type: "text/plain" }))).status === 400, "only a PDF or a photo is read");
    let r = await form(a, "/api/invoice-match/read", { productionId: emptyPid });
    ok(r.status === 400 && (await r.json()).error.includes("no budget lines"), "a show with no budget says so before reading anything");
    ok((await form(a, "/api/invoice-match/read", {}, null)).status === 400, "reading needs a file");

    // File onto the existing spend item, as the top suggestion
    r = await form(a, "/api/invoice-match/attach", { lineId: light.id, expenseId: movers.id, supplier: "White Light", invoiceNumber: "WL-1001", net: 1200, vat: 240, gross: 1440, dueDate: "2027-01-05", issuedForPayment: true, topLineId: light.id, topExpenseId: movers.id, rank: 0 });
    let j = await r.json();
    let e = await db.expense.findUnique({ where: { id: movers.id }, include: { documents: true } });
    ok(r.status === 201 && j.expense.id === movers.id, "an invoice is filed on the spend item chosen");
    ok(e.spent === 1440 && e.committed === 1500 && e.documents.length === 1 && e.documents[0].invoiceNet === 1200 && e.documents[0].invoiceNumber === "WL-1001" && e.documents[0].issuedForPayment, "its gross cost is the invoices' total; net cost stays at what was committed while it covers the invoice");
    ok(e.paymentDue?.toISOString().slice(0, 10) === "2027-01-05" && e.supplier === "White Light Ltd", "an empty due date is filled in; the supplier already there is kept");

    r = await form(a, "/api/invoice-match/attach", { lineId: light.id, expenseId: movers.id, supplier: "White Light Ltd", invoiceNumber: "WL 1001", gross: 100 });
    j = await r.json();
    ok(r.status === 409 && j.duplicate?.expenseLabel === "Moving lights" && /already on Lighting: Hire › Moving lights/.test(j.error), "the same invoice number again is warned about, not filed");
    r = await form(a, "/api/invoice-match/attach", { lineId: light.id, expenseId: movers.id, supplier: "White Light Ltd", invoiceNumber: "WL-1002", net: 1000, vat: 200, gross: 1200, rank: -1 });
    j = await r.json();
    e = await db.expense.findUnique({ where: { id: movers.id } });
    ok(r.status === 201 && e.spent === 2640 && e.committed === 2200, "a second invoice takes net cost up to what's been invoiced (£2,200)");
    ok(j.flags.length === 1 && j.flags[0].includes("over its PM budget of £2,000.00"), "and says it's gone over the spend item's PM budget");
    r = await form(a, "/api/invoice-match/attach", { lineId: light.id, expenseId: movers.id, invoiceNumber: "WL-1002", gross: 1, confirmDuplicate: true });
    ok(r.status === 201, "a repeated number can be filed anyway once confirmed");

    // A new spend item on a line
    ok((await form(a, "/api/invoice-match/attach", { lineId: set.id, gross: 50 })).status === 400, "a new spend item needs saying what it's for");
    ok((await form(a, "/api/invoice-match/attach", { lineId: set.id, description: "Paint" })).status === 400, "and the invoice needs a total");
    ok((await form(a, "/api/invoice-match/attach", { lineId: set.id, expenseId: movers.id, gross: 50 })).status === 400, "a spend item from another line is refused");
    r = await form(a, "/api/invoice-match/attach", { lineId: set.id, supplier: "Paint Supplies Ltd", poNumber: "PO-2026-010", invoiceNumber: "PS-9", issueDate: "2026-12-10", net: 1100, vat: 220, description: "Scenic paint", topLineId: light.id, rank: -1 });
    j = await r.json();
    const fresh = await db.expense.findUnique({ where: { id: j.expense.id }, include: { documents: true } });
    ok(r.status === 201 && fresh.budgetLineId === set.id && fresh.description === "Scenic paint" && fresh.supplier === "Paint Supplies Ltd" && fresh.poNumber === "PO-2026-010" && fresh.phase === "running", "a new spend item is made from the invoice, in the phase its date falls in");
    ok(fresh.committed === 1100 && fresh.spent === 1320 && fresh.documents[0].invoiceAmount === 1320, "with the invoice's net and gross (gross worked out from net + VAT)");
    ok(j.flags.some(x => x.startsWith("Takes Set: Build over budget")), "and the warning that it takes the line over");
    ok((await db.notification.count({ where: { link: `/productions/${pid}?section=budget`, title: { startsWith: "Over budget: Set: Build" } } })) >= 1, "the usual over-budget alert goes out too");
    ok((await db.expense.count({ where: { id: timber.id } })) === 1, "other spend items are left alone");

    const log = await db.invoiceMatchLog.findMany({ where: { productionId: pid }, orderBy: { id: "asc" } });
    ok(log.length === 4 && log[0].rank === 0 && log[0].chosenExpenseId === movers.id && log[3].chosenExpenseId === fresh.id && log[3].topLineId === light.id, "each filing is logged against the top suggestion");
    j = await (await a("/api/invoice-match/stats")).json();
    ok(j.of >= 2 && j.right >= 1, "Finance shows how often the top suggestion had the right line");
    ok((await fr("/api/invoice-match/stats")).status === 403, "freelancers don't see the tally");
  } finally {
    if (pid) {
      await db.invoiceMatchLog.deleteMany({ where: { productionId: pid } });
      await db.notification.deleteMany({ where: { link: `/productions/${pid}?section=budget` } });
      await db.production.delete({ where: { id: pid } });
    }
    if (emptyPid) await db.production.delete({ where: { id: emptyPid } });
  }
});
