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

  // Kit folders, like Flex (11 Dec 2026)
  const { cleanFolder, kitTree, folderPaths, pathOf } = await import("../lib/kitFolders.ts");
  ok(cleanFolder("moving heads > spots") === "moving heads / spots" && cleanFolder(" Moving heads › Spots ") === "Moving heads / Spots", "a folder can be typed with /, > or ›");
  ok(cleanFolder("  ") === null && cleanFolder(null) === null && cleanFolder(" / / ") === null, "a blank folder is no folder");
  ok(cleanFolder("a/b/c/d/e/f/g") === "a / b / c / d / e / f", "at most 6 folders deep (Flex goes 5 deep inside a category)");
  ok(eq(pathOf({ name: "x", category: null, folder: null }), ["Other"]), "no category is Other");
  const stock = [
    { id: 1, name: "Robe Spiider", category: "Lighting", folder: "Moving heads / Washes" },
    { id: 2, name: "Robe Pointe", category: "Lighting", folder: "Moving heads / Spots" },
    { id: 3, name: "Source 4 26°", category: "Lighting", folder: "Generics" },
    { id: 4, name: "Lamp oil", category: null },
    { id: 5, name: "16A cable 10m", category: "Cable", folder: "16A" },
    { id: 6, name: "Hazer", category: "Atmospherics" },
    { id: 7, name: "ETC Ion", category: "lighting" },
  ];
  const tree = kitTree(stock);
  ok(eq(tree.map(f => f.name), ["Atmospherics", "Cable", "Lighting", "Other"]), "categories run A to Z, with Other last");
  const light = tree.find(f => f.name === "Lighting");
  ok(light.count === 4 && light.items.map(p => p.name).join() === "ETC Ion", "a category counts all its kit, and 'lighting' joins 'Lighting'");
  ok(eq(light.folders.map(f => f.name), ["Generics", "Moving heads"]), "folders inside run A to Z");
  const heads = light.folders.find(f => f.name === "Moving heads");
  ok(heads.count === 2 && eq(heads.folders.map(f => f.name), ["Spots", "Washes"]) && heads.folders[0].items[0].name === "Robe Pointe", "folders inside folders hold their own kit");
  ok(eq(folderPaths(stock, "Lighting"), ["Generics", "Moving heads", "Moving heads / Spots", "Moving heads / Washes"]), "the Kit page suggests every folder in use in that category");
  ok(searchKit(stock, "spots").map(p => p.name).join() === "Robe Pointe", "search finds kit by its folder too");
  const { keyOf, inFolder, byFolder } = await import("../lib/kitFolders.ts");
  const pointe = stock[1];
  ok(keyOf(pointe) === heads.folders[0].key, "a product's folder key matches the tree's");
  ok(inFolder(pointe, "/lighting") && inFolder(pointe, "/lighting/moving heads") && !inFolder(pointe, "/lighting/generics") && inFolder(pointe, ""), "picking a folder shows its kit and the kit in the folders inside it");
  ok(!inFolder({ name: "x", category: "Lighting stands" }, "/lighting"), "a folder whose name starts the same isn't inside it");
  ok(eq(byFolder(stock).map(g => g.label), ["Atmospherics", "Cable › 16A", "Lighting", "Lighting › Generics", "Lighting › Moving heads › Spots", "Lighting › Moving heads › Washes", "Other"]), "the Kit page's headings are the full folder names, in the tree's order");
  return results;
};
