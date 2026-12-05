import { run } from "./lib.mjs";

// Rental T&Cs (5 Dec 2026): a rentals space keeps its terms, admins set them, and its hires carry
// them so the quote and confirmation PDFs can print them on the last page.
export default () => run("rental-terms", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const a = await login(admin.email), m = await login(member.email);
  const put = (who, id, body) => who(`/api/entities/${id}`, { method: "PUT", body: JSON.stringify(body) });
  let e = null;
  try {
    const Q = await import("../lib/rentalTermsText.ts");
    {
      ok(Q.isTermsHeading("1. DEFINITIONS") && Q.isTermsHeading("PRODUCTION SOLUTIONS GROUP LIMITED (“PSG”)"), "numbered and capital lines print as headings");
      ok(!Q.isTermsHeading("1.1. “The Company” means Production Solutions Group Limited") && !Q.isTermsHeading("Rental Terms and Conditions"), "ordinary clauses don't");
    }
    e = await db.entity.create({ data: { name: "Terms test co", slug: "terms-test", hasSpace: true, spaceKind: "rentals" } });
    ok((await put(m, e.id, { rentalTerms: "1. HIRE\n1.1. Be nice." })).status === 403, "only admins set the terms");
    let r = await put(a, e.id, { rentalTerms: "  1. HIRE\r\n1.1. Be nice.  " });
    ok(r.status === 200 && (await r.json()).rentalTerms === "1. HIRE\n1.1. Be nice.", "terms are saved, trimmed, with plain line breaks");
    ok((await put(a, e.id, { rentalTerms: "x".repeat(40_001) })).status === 400, "very long terms are refused");
    ok((await put(a, e.id, { rentalTerms: 5 })).status === 400, "terms must be text");
    const hire = await db.rentalHire.create({ data: { entityId: e.id, number: "H-2099-001", title: "Terms hire", status: "quote", outDate: new Date("2099-01-01"), returnDate: new Date("2099-01-02") } });
    r = await a(`/api/rentals/hires/${hire.id}`);
    ok(r.status === 200 && (await r.json()).entity?.rentalTerms === "1. HIRE\n1.1. Be nice.", "a hire carries its space's terms for the PDF");
    r = await put(a, e.id, { rentalTerms: "   " });
    ok(r.status === 200 && (await r.json()).rentalTerms === null, "emptying the box removes the terms page");
  } finally {
    if (e) {
      await db.rentalHire.deleteMany({ where: { entityId: e.id } });
      await db.entity.delete({ where: { id: e.id } });
    }
  }
});
