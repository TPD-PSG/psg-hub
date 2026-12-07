import { run } from "./lib.mjs";

// Productions list sort (8 Dec 2026): by name, or by start date either way, undated shows last.
// Pure rule only; the page splits Confirmed from Pencilled before sorting each.
export default () => run("production-sort", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { sortProductions } = await import("../lib/productionSort.ts");
  const list = [
    { name: "beau", startDate: "2027-02-23" },
    { name: "Curious Incident", startDate: null },
    { name: "Annie", startDate: "2027-06-01" },
    { name: "Zorro", startDate: "2026-12-01" },
  ];
  const names = by => sortProductions(list, by).map(p => p.name).join(", ");
  ok(names("name") === "Annie, beau, Curious Incident, Zorro", "name sort ignores capitals");
  ok(names("date-asc") === "Zorro, beau, Annie, Curious Incident", "soonest first, undated last");
  ok(names("date-desc") === "Annie, beau, Zorro, Curious Incident", "latest first, undated still last");
  ok(list[0].name === "beau", "the list it's given isn't changed");
});
