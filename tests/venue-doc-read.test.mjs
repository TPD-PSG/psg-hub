// AI reads venue files from OneDrive into the venue's cells (8 Dec 2026): the rules only (never calls Claude).
// Newest document wins, even over typed values; values a document doesn't state are left alone.
export default async () => {
  const results = [];
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { READ_FIELDS, readField, coerce, plan, readSources, contactKey, readable, summary } = await import("../lib/venueDocReadCore.ts");
  const { SECTIONS } = await import("../lib/venueDirectoryCore.ts");

  // Which cells
  const keys = READ_FIELDS.map(f => f.key);
  ok(keys.includes("dropOff.dockHeightMm") && keys.includes("detail.stageWidthMm") && keys.includes("venue.postcode") && keys.includes("venue.techSpecDate"), "dock, stage, basics and the tech spec date can be filled");
  ok(!keys.includes("venue.aliases") && !keys.includes("venue.country"), "other names and country are left to people");
  ok(new Set(keys).size === keys.length, "every cell has its own key");
  const sectionCount = SECTIONS.reduce((n, s) => n + s.fields.length, 0) - 2 + 7;
  ok(keys.length === sectionCount, `every directory cell is covered (${keys.length})`);

  // Values
  const mm = readField("detail.stageWidthMm").kind, kg = readField("detail.flyBarLimitKg").kind;
  ok(coerce(mm, "10500") === 10500 && coerce(mm, "10.5m") === 10500 && coerce(mm, "1,050 cm") === 10500 && coerce(mm, "10500 mm") === 10500, "lengths in mm, cm or m become millimetres");
  ok(coerce(mm, "about 10m") === null && coerce(mm, "0") === null && coerce(mm, "n/a") === null, "vague, zero or n/a lengths are left out");
  ok(coerce(kg, "250") === 250 && coerce(kg, "2 tonnes") === 2000 && coerce(kg, "1.5t") === 1500, "weights in kg or tonnes become kilograms");
  ok(coerce("int", "12") === 12 && coerce("int", "12.5") === null && coerce("int", "lots") === null, "counts must be whole numbers");
  ok(coerce("bool", "Yes") === true && coerce("bool", "no") === false && coerce("bool", "sometimes") === null, "yes / no");
  ok(coerce(readField("dropOff.dockType").kind, "tail_lift") === "tail_lift" && coerce(readField("dropOff.dockType").kind, "Level dock") === "level" && coerce(readField("dropOff.dockType").kind, "a big one") === null, "choices take the code or the label, nothing else");
  const d = coerce("date", "2025-03-01");
  ok(d instanceof Date && d.toISOString().startsWith("2025-03-01") && coerce("date", "March 2025") === null && coerce("date", "1890-01-01") === null, "dates are YYYY-MM-DD and sensible");
  ok(coerce("text", "  Hard rubber  ") === "Hard rubber" && coerce("text", "x".repeat(300)).length === 200 && coerce("text", "") === null && coerce("text", "Not stated") === null, "text is trimmed, capped, and blanks are left out");

  // Newest wins
  const jan = { id: 1, name: "Tech Spec 2024.pdf", modified: new Date("2024-01-10T00:00:00Z") };
  const jun = { id: 2, name: "Tech Spec 2025.pdf", modified: new Date("2025-06-10T00:00:00Z") };
  const current = { "detail.stageWidthMm": 9000, "detail.prosWidthMm": null, "dropOff.bays": 2 };
  let r = plan(jun, [{ field: "detail.stageWidthMm", value: "10500" }, { field: "detail.prosWidthMm", value: "9m" }, { field: "dropOff.bays", value: "2" }], current, {});
  ok(r.changes.length === 2 && r.changes.find(c => c.field === "stageWidthMm")?.value === 10500, "a typed value is overwritten by the document (Toby)");
  ok(!r.changes.some(c => c.field === "bays") && r.sources["dropOff.bays"]?.docId === 2, "the same value isn't a change, but the document is noted as its source");
  ok(!r.changes.some(c => c.field === "flyBars"), "cells the document doesn't state are left alone");
  const after = { ...current, "detail.stageWidthMm": 10500, "detail.prosWidthMm": 9000 };
  r = plan(jan, [{ field: "detail.stageWidthMm", value: "9800" }, { field: "detail.gridHeightMm", value: "18m" }], after, r.sources);
  ok(!r.changes.some(c => c.field === "stageWidthMm") && r.sources["detail.stageWidthMm"].docId === 2, "an older file read later doesn't undo a newer one");
  ok(r.changes.some(c => c.field === "gridHeightMm" && c.value === 18000), "an older file still fills cells no newer file gave");
  const jun2 = { ...jun, modified: new Date("2025-07-01T00:00:00Z") };
  r = plan(jun2, [{ field: "detail.stageWidthMm", value: "10600" }], after, r.sources);
  ok(r.changes[0]?.value === 10600, "a changed version of the same file replaces its own values");
  r = plan(jun, [{ field: "nope.field", value: "1" }, { field: "detail.stageWidthMm", value: "11m" }, { field: "detail.stageWidthMm", value: "12m" }], after, {});
  ok(r.changes.length === 1 && r.changes[0].value === 11000, "unknown cells are ignored and the first answer for a cell is used");

  ok(Object.keys(readSources("not json")).length === 0 && readSources('{"a":{"docId":1}}').a.docId === 1, "sources are read safely");
  ok(contactKey("Mr. John  Smith") === contactKey("john smith") && contactKey("Jo Smith") !== contactKey("John Smith"), "contacts match by name, titles and case aside");

  // Which files
  ok(readable("Spec.pdf", "application/pdf") === "pdf" && readable("Spec.docx", "x") === "word" && readable("Hanging Plot.xlsx", "x") === "sheet" && readable("dock.jpg", "image/jpeg") === "image", "PDF, Word, spreadsheets and photos are read");
  ok(readable("plan.dwg", "image/vnd.dwg") === null && readable("old.doc", "application/msword") === null && readable("walk.mp4", "video/mp4") === null, "drawings, old Word files and videos aren't");
  ok(summary(12, 2, 0) === "12 cells, 2 contacts" && summary(1, 0, 3) === "1 cell, 3 tech spec lines" && summary(0, 0, 0) === "Nothing new", "what a read did, in words");
  // Typing over a cell removes its "from this file" mark; untouched cells keep theirs
  const { keepSources } = await import("../lib/venueDocReadCore.ts");
  const src = { "detail.stageWidthMm": { docId: 2 }, "detail.gridHeightMm": { docId: 1 }, "dropOff.bays": { docId: 2 } };
  const kept = keepSources(src, "detail", { stageWidthMm: 10500, gridHeightMm: 18000 }, { stageWidthMm: 10000, gridHeightMm: 18000 });
  ok(!kept["detail.stageWidthMm"] && kept["detail.gridHeightMm"] && kept["dropOff.bays"], "a typed-over cell loses its source mark; the rest keep theirs");
  const d1 = new Date("2025-03-01T00:00:00Z");
  ok(keepSources({ "venue.techSpecDate": { docId: 1 } }, "venue", { techSpecDate: d1 }, { techSpecDate: new Date(d1) })["venue.techSpecDate"], "the same date saved again keeps its mark");

  // The Documents tab in sections (Toby, 8 Dec): tech spec, then ground plans and sections, then the rest by type
  const { groupDocs } = await import("../lib/venueDirectoryCore.ts");
  const g = groupDocs([{ name: "Parking.pdf", kind: "parking" }, { name: "GP.pdf", kind: "ground_plan" }, { name: "Spec.pdf", kind: "tech_spec" }, { name: "Notes.pdf" },
    { name: "Section.pdf", kind: "section" }, { name: "Plot.xlsx", kind: "flying" }, { name: "Old GP.pdf", kind: "ground_plan" }]);
  ok(g.map(x => x.title).join("|") === "Tech spec|Ground plans and sections|Other documents", "sections in order: tech spec, ground plans and sections, others");
  ok(g[1].docs.map(d => d.name).join(",") === "GP.pdf,Old GP.pdf,Section.pdf" && g[2].docs.map(d => d.name).join(",") === "Plot.xlsx,Parking.pdf,Notes.pdf", "within a section, by type, then as listed; no type counts as Other");
  ok(groupDocs([{ name: "a", kind: "lighting" }]).length === 1 && groupDocs([]).length === 0, "empty sections aren't shown");
  return results;
};
