// The hire kit picker's search rules (5 Dec 2026): a typed quantity, and matching every word.
export default async () => {
  const results = [];
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { splitQty, searchKit } = await import("../lib/kitSearch.ts");
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok(eq(splitQty("12 x source 4"), { qty: 12, text: "source 4" }), "'12 x source 4' is 12 of 'source 4'");
  ok(eq(splitQty("12x source"), { qty: 12, text: "source" }), "'12x source' is 12 of 'source'");
  ok(eq(splitQty("6 cloud"), { qty: 6, text: "cloud" }), "'6 cloud' is 6 of 'cloud'");
  ok(eq(splitQty("source 4"), { qty: null, text: "source 4" }), "a number later on is part of the name");
  ok(eq(splitQty("750mm boom"), { qty: null, text: "750mm boom" }), "'750mm boom' is a name, not 750 of 'mm boom'");
  ok(eq(splitQty("0 cable"), { qty: 1, text: "cable" }), "a quantity of 0 becomes 1");
  const kit = [
    { name: "Source 4 26°", category: "Lighting" }, { name: "Source 4 36°", category: "Lighting" },
    { name: "16A cable 10m", category: "Cable" }, { name: "16A cable 5m", category: "Cable" },
    { name: "Robe MegaPointe", category: "Lighting", manufacturer: "Robe" }, { name: "Open source cable", category: "Cable" },
  ];
  ok(eq(searchKit(kit, "source 26").map(p => p.name), ["Source 4 26°"]), "every word has to match");
  ok(eq(searchKit(kit, "cable 10m").map(p => p.name), ["16A cable 10m"]), "'cable 10m' finds the 10m cable only");
  ok(searchKit(kit, "source")[0].name.startsWith("Source"), "names starting with the word come first");
  ok(eq(searchKit(kit, "lighting robe").map(p => p.name), ["Robe MegaPointe"]), "category and make count too");
  ok(searchKit(kit, "  ").length === 0, "an empty search shows nothing");
  ok(searchKit(kit, "cable", 2).length === 2, "the list is capped");
  return results;
};
