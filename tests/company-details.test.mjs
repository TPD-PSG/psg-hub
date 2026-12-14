import { run, BASE } from "./lib.mjs";
import { cleanDetails, maskBank } from "../lib/companyDetailsCore.ts";

// Company details: logo, numbers, addresses in one place; bank details shown masked (14 Dec 2026)
export default () => run("company-details", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  let c = cleanDetails({ companyNumber: "sc 123456", vatNumber: "gb123456789", website: "example.test", legalName: "  ZZ Ltd " });
  ok(c.data?.companyNumber === "SC123456" && c.data.vatNumber === "GB 123 4567 89" && c.data.website === "https://example.test" && c.data.legalName === "ZZ Ltd", "numbers are tidied into their usual shape");
  ok("error" in cleanDetails({ vatNumber: "12345" }) && "error" in cleanDetails({ companyNumber: "123" }) && "error" in cleanDetails({ email: "nope" }), "a wrong VAT number, company number or email is refused");
  const m = maskBank({ accountName: "ZZ", sortCode: "12-34-56", accountNumber: "12345678", iban: null });
  ok(m.accountNumber === "••••5678" && m.set && m.iban === null, "bank details are shown masked");

  const tag = Date.now().toString(36).slice(-5);
  let ent;
  try {
    ent = await db.entity.create({ data: { name: `ZZ Details Co ${tag}`, bankAccountNumber: "87654321", bankSortCode: "11-22-33" } });
    const a = await login(admin.email), mem = await login(member.email);
    ok((await mem(`/api/entities/${ent.id}/details`)).status === 403, "only admins see company details");
    let r = await a(`/api/entities/${ent.id}/details`, { method: "PUT", body: JSON.stringify({ legalName: "ZZ Details Ltd", companyNumber: "01234567", vatNumber: "123 4567 89", documentAddress: "1 ZZ Street", phone: "020 0000 0000", email: "zz@example.test" }) });
    const j = await r.json();
    ok(r.ok && j.vatNumber === "GB 123 4567 89" && j.documentAddress === "1 ZZ Street", "an admin saves them");
    const p = await db.companyProfile.findUnique({ where: { entityId: ent.id } });
    const e = await db.entity.findUnique({ where: { id: ent.id } });
    ok(p?.companyNumber === "01234567" && p.phone === "020 0000 0000" && e.address === "1 ZZ Street", "into the profile tender forms and invoices read, and the company's letterhead");
    ok(j.bank.accountNumber === "••••4321" && !JSON.stringify(j).includes("87654321"), "the full account number never leaves the server");
    r = await a(`/api/entities/${ent.id}/details`, { method: "PUT", body: JSON.stringify({ bankAccountNumber: "99999999" }) });
    ok((await db.entity.findUnique({ where: { id: ent.id } })).bankAccountNumber === "87654321", "bank details can't be changed from here");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    const fd = new FormData(); fd.append("logo", new Blob([png], { type: "image/png" }), "logo.png");
    r = await fetch(`${BASE}/api/entities/${ent.id}/logo`, { method: "POST", body: fd, headers: { cookie: a.cookie } });
    const g = await mem(`/api/entities/${ent.id}/logo`);
    ok(r.ok && g.ok && (g.headers.get("content-type") ?? "").includes("image/png"), "a logo uploaded here shows for PSG staff without a space");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally { if (ent) await db.entity.delete({ where: { id: ent.id } }).catch(() => {}); }
});
