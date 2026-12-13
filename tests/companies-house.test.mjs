import { run } from "./lib.mjs";

// Companies House look-up (13 Dec 2026): the plain rules (address lines, names, numbers), who can use the
// look-up, and the company number saved on clients and suppliers. Never calls Companies House itself.
export default () => run("companies-house", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), f = await login(free.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const made = { client: [], supplier: [] };
  try {
    const C = await import("../lib/companiesHouse.ts");
    const L = await import("../lib/clients.ts");
    ok(C.addressText({ premises: "291", address_line_1: "Mare Street", locality: "London", postal_code: "E8 1EJ", country: "United Kingdom" }) === "291 Mare Street\nLondon\nE8 1EJ", "the registered office becomes address lines, premises with the street, no 'United Kingdom'");
    ok(C.addressText({ address_line_1: "Rue X", locality: "Paris", country: "France" }).endsWith("\nFrance") && C.addressText(null) === "", "a foreign country is kept; no address is blank");
    ok(C.niceName("HACKNEY EMPIRE LIMITED") === "Hackney Empire Limited" && C.niceName("TUCKSHOP THEATRICALS LTD") === "Tuckshop Theatricals LTD", "names come out of capitals, LTD stays");
    const items = C.searchItems({ items: [{ title: "ZZ EXAMPLE LTD", company_number: "01234567", company_status: "active", address: { address_line_1: "1 Road", postal_code: "AB1 2CD" } }, { title: "NO NUMBER" }] });
    ok(items.length === 1 && items[0].number === "01234567" && items[0].address === "1 Road\nAB1 2CD" && items[0].status === "active", "search results keep name, number, status and address");
    ok(L.companyNumberOf("2203926") === "02203926" && L.companyNumberOf("sc 123456") === "SC123456" && L.companyNumberOf("hello") === null && L.companyNumberOf("123456789") === null, "company numbers are tidied to Companies House's 8 characters");

    ok([401, 302, 303, 307].includes((await anon("/api/companies-house")).status), "the look-up needs signing in");
    ok((await f("/api/companies-house")).status === 403, "and is for PSG staff only");
    const r = await m("/api/companies-house");
    const d = await json(r);
    ok(r.status === 200 && typeof d.on === "boolean", "staff can see whether it's switched on");
    if (d.on) ok((await a("/api/companies-house?number=hello")).status === 400, "a number that isn't one is refused");

    let res = await a("/api/clients", { method: "POST", body: JSON.stringify({ name: "ZZ Example CH Client", companyNumber: "2203926" }) });
    const c = await json(res);
    if (c.id) made.client.push(c.id);
    ok(res.status < 300 && (await db.client.findUnique({ where: { id: c.id } }))?.companyNumber === "02203926", "a client keeps their company number, tidied");
    res = await a("/api/suppliers", { method: "POST", body: JSON.stringify({ name: "ZZ Example CH Supplier", companyNumber: "sc123456" }) });
    const s = await json(res);
    if (s.id) made.supplier.push(s.id);
    ok(res.status < 300 && (await db.supplier.findUnique({ where: { id: s.id } }))?.companyNumber === "SC123456", "so does a supplier");
  } catch (e) {
    results.push(`FAIL  companies-house crashed: ${e.message}`);
  } finally {
    await db.client.deleteMany({ where: { id: { in: made.client } } });
    await db.supplier.deleteMany({ where: { id: { in: made.supplier } } });
  }
});
