import crypto from "crypto";
import { run } from "./lib.mjs";
import { vatBoxes, lastQuarter } from "../lib/vatSummaryCore.ts";

// VAT return summary (13 Dec 2026). The sums, then the page's figures moving by exactly a set of ZZ
// invoices dated on a far-future day (so nothing else on the database is in range). Removed at the end.
export default () => run("vat-summary", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const b = vatBoxes({
    sales: [{ net: 1000, vat: 200, credit: false }, { net: 100, vat: 20, credit: true }],
    purchases: [{ net: 500, vat: 100, credit: false }, { net: 50, vat: 10, credit: true }],
    expenses: [{ net: 40.4, vat: 8.08 }], reliefs: [{ vat: 33.33 }],
  });
  ok(b.box1 === 180 && b.box3 === 180, "box 1: sales VAT less credit notes");
  ok(b.box4 === 131.41, "box 4: purchases less credits, plus expenses and bad debt relief");
  ok(b.box5 === 48.59, "box 5: 3 − 4");
  ok(b.box6 === 900 && b.box7 === 490, "boxes 6 and 7 in whole pounds, credits taken off");
  ok(JSON.stringify(lastQuarter(new Date("2026-12-13"))) === JSON.stringify({ from: "2026-07-01", to: "2026-09-30" }) && lastQuarter(new Date("2027-02-01")).from === "2026-10-01", "starts on the last complete quarter");

  const a = await login(users[3].email);
  const tag = crypto.randomBytes(3).toString("hex");
  const ids = [];
  try {
    const day = new Date("2099-03-15T00:00:00Z");
    const mk = data => db.companyInvoice.create({ data: { party: `ZZ Example VAT ${tag}`, description: "ZZ", issueDate: day, ...data } }).then(x => { ids.push(x.id); return x; });
    const s = await mk({ type: "sales", status: "sent", number: `ZZV${tag}1`, netAmount: 1000, vatAmount: 200 });
    await mk({ type: "sales", kind: "credit", status: "sent", number: `ZZV${tag}C`, netAmount: 250, vatAmount: 50, creditForId: s.id });
    await mk({ type: "sales", status: "draft", netAmount: 999, vatAmount: 199.8 });
    await mk({ type: "sales", status: "void", number: `ZZV${tag}V`, netAmount: 777, vatAmount: 155.4 });
    await mk({ type: "purchase", status: "received", netAmount: 300, vatAmount: 60 });
    const res = await a("/api/finance/vat?from=2099-03-01&to=2099-03-31");
    const j = await res.json();
    ok(res.status === 200 && j.boxes.box1 === 150 && j.boxes.box4 === 60 && j.boxes.box5 === 90 && j.boxes.box6 === 750 && j.boxes.box7 === 300, "from real invoices: £150 due, £60 back, £90 to pay (void and draft left out)");
    ok(j.counts.draftsNotCounted === 1, "says one draft dated in the period isn't counted");
    ok((await a("/api/finance/vat?from=2099-04-01&to=2099-03-01")).status === 400, "dates the wrong way round are refused");
  } finally {
    await db.companyInvoice.deleteMany({ where: { id: { in: ids }, creditForId: { not: null } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { id: { in: ids } } }).catch(() => {});
  }
});
