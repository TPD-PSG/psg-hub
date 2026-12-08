import { run } from "./lib.mjs";
import { matchKey, matchScore, bestFolder, guessKind, shareIdFor, isShareLink, mimeFor, SKIP_FOLDER, joinPath } from "../lib/venueOneDriveCore.ts";

// Venue documents from OneDrive (8 Dec 2026, OneDrive → Hub only, matched by name then confirmed). The
// matching rules, then the routes with a made-up folder list. Never reaches Microsoft: the dev server must
// run without the AZURE_* variables. Uses its own venues and folders, removed at the end.
export default () => run("venue-onedrive", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── The rules ───────────────────────────────────────────────────────────
  ok(matchKey("17. Richmond Theatre (ATG)") === "richmond" && matchKey("RICHMOND THEATRE") === "richmond", "numbering, brackets and common words are ignored");
  ok(matchKey("The Theatre Royal") === "theatre royal" && matchScore(["Theatre Royal"], "THE THEATRE ROYAL") === 3, "a name made only of common words keeps them");
  ok(matchKey("Arts & Crafts") === "arts crafts", "& is read as and");
  ok(matchScore(["Richmond Theatre"], "Richmond Theatre") === 3, "same name → 3");
  ok(matchScore(["Grand Opera House York"], "Grand Opera House") === 2, "one starts the other → 2");
  ok(matchScore(["New Wimbledon Theatre"], "Wimbledon New") === 1, "same words in another order → 1");
  ok(matchScore(["Richmond Theatre"], "Plans and Load Information") === 0, "no match → 0");
  ok(matchScore(["Bristol Hippodrome", "The Hippodrome Bristol"], "Hippodrome Bristol") === 3, "other names count");

  const F = (itemId, name, depth = 3) => ({ itemId, name, path: `UK › Regional › ${name}`, depth });
  const folders = [F("a", "Richmond Theatre"), F("b", "Grand Theatre", 3), F("c", "Grand Theatre", 3), F("d", "Wimbledon"), F("e", "Wimbledon", 4)];
  ok(bestFolder({ name: "Richmond Theatre" }, folders)?.folder.itemId === "a", "the matching folder is suggested");
  ok(bestFolder({ name: "Grand Theatre" }, folders) === null, "two equally good folders → no suggestion");
  ok(bestFolder({ name: "New Wimbledon Theatre", aliases: "Wimbledon" }, folders)?.folder.itemId === "e", "a deeper folder wins over its parent's name");
  ok(bestFolder({ name: "Richmond Theatre" }, folders, new Set(["a"])) === null, "a folder already linked isn't suggested again");
  ok(bestFolder({ name: "Nowhere Arts" }, folders) === null, "no match → no suggestion");

  ok(guessKind("Richmond Ground Plan.pdf") === "ground_plan" && guessKind("Section.dwg") === "section", "ground plans and sections are recognised");
  ok(guessKind("Load in dock.jpg") === "get_in_photo" && guessKind("Dressing Room list MH.pdf") === "dressing_rooms", "dressing rooms and get-in photos are recognised");
  ok(guessKind("Fire evacuation plan.pdf") === "safety", "an evacuation plan is a safety file, not a ground plan");
  // Real file names from the venue library (8 Dec 2026)
  const real = [
    ["2360-012 D Grid Plan Loadings.pdf", "1. Plans and Load Information › Load Documents", "load_ratings"],
    ["1240-17-03-001 Orchestra Pit.pdf", "1. Plans and Load Information › Load Documents", "load_ratings"],
    ["ATG MIL_KEYNP1-A3 1-100.pdf", "1. Plans and Load Information › Ground Plans and Cross Sections", "ground_plan"],
    ["ATG Sto_GlopPS6-A3 SECTION.pdf", "1. Plans and Load Information › Plans and Cross Sections", "section"],
    ["Theatre Royal Brighton Hanging Plot 2025.xlsx", "3. Further Technical Information", "flying"],
    ["The Ambassadors Theatre Bar Positions August 2023.docx", "3. Further Technical Information", "flying"],
    ["Fly system SWL notice.pdf", "3. Further Technical Information › 1. Rigging, Suspension and Flying Systems", "flying"],
    ["Globe Lx plan 2021.pdf", "3. Further Technical Information", "lighting"],
    ["Cliffs Pavilion House Rig Patch Sheet 2025.pdf", "3. Further Technical Information", "lighting"],
    ["2025 NVT FOH LX Plan.pdf", "3. Further Technical Information", "lighting"],
    ["Production Electrics Pack 2023.pdf", "3. Further Technical Information", "lighting"],
    ["Production Sound Pack 2023.pdf", "3. Further Technical Information", "sound"],
    ["TRB FOH Plan.pdf", "3. Further Technical Information", "foh_plan"],
    ["ATG Technical Operations Guidance - Pyrotechnics and Flame Effects (230105).pdf", "2. Technical Operations Safety", "safety"],
    ["Safe Working Agreement.pdf", "2. Technical Operations Safety", "safety"],
    ["RMS - Temporary Rigging and Suspension Completion Certificate - v3 - April 2024.docx", "2. Technical Operations Safety", "forms"],
    ["Front of House Questions.docx", "3. Further Technical Information", "forms"],
    ["Welcome Letter 2025 - TRB.pdf", "3. Further Technical Information", "welcome_pack"],
    ["5. Empire staff contacts.pdf", "3. Further Technical Information", "contacts"],
    ["3. Carparks.pdf", "3. Further Technical Information", "parking"],
    ["Parking Plan 2022.pdf", "3. Further Technical Information", "parking"],
    ["Addendum to Technical Casual Rates of Pay (TRG & KTG) 2025.pdf", "3. Further Technical Information › House Agreement & Addendum to Casual Rates of Pay", "crew_rates"],
    ["Theatre Royal Basic Dimensions.docx", "3. Further Technical Information", "tech_spec"],
  ];
  const wrong = real.filter(([n, f, k]) => guessKind(n, f) !== k).map(([n, f, k]) => `${n} → ${guessKind(n, f)} (want ${k})`);
  ok(wrong.length === 0, `real venue file names get the right type${wrong.length ? `: ${wrong.join("; ")}` : ""}`);
  ok(guessKind("Richmond Tech Spec 2025 v1.pdf") === "tech_spec" && guessKind("Technical Specification.docx", "3. Further Technical Information") === "tech_spec" && guessKind("Notes.pdf", "3. Further Technical Information") === "other", "tech specs are recognised by name");
  ok(mimeFor("a.PDF", null) === "application/pdf" && mimeFor("a.docx", "application/octet-stream").includes("wordprocessingml") && mimeFor("x.bin") === "application/octet-stream", "file types from the name when OneDrive doesn't say");
  ok(SKIP_FOLDER.test("OLD DO NOT USE") && SKIP_FOLDER.test("Archive 2019") && SKIP_FOLDER.test("_private") && !SKIP_FOLDER.test("Oldham Coliseum"), "old and archive folders are skipped, Oldham isn't");
  ok(shareIdFor("https://x.sharepoint.com/:f:/s/A/B?e=1").startsWith("u!") && !/[=+/]/.test(shareIdFor("https://x.sharepoint.com/:f:/s/A/B?e=1>>")), "sharing links become Graph share ids");
  ok(isShareLink("https://productionsolutionsgroup.sharepoint.com/:f:/s/V/abc") && !isShareLink("https://example.test/x") && !isShareLink("http://a.sharepoint.com/x"), "only SharePoint https links are accepted");
  ok(joinPath(["UK", "", "Richmond"]) === "UK › Richmond", "paths read left to right");

  // ── The routes (no Microsoft 365 app) ───────────────────────────────────
  const venues = [], tag = `zz-od-${Date.now()}`;
  try {
    const a = await login(admin.email), m = await login(member.email), fl = await login(freelancer.email);
    const status = await json(await a("/api/venues/onedrive"));
    if (status.configured) { results.push("FAIL  venue-onedrive must run with the dev server's AZURE_* variables unset (it would reach Microsoft)"); return; }

    const v1 = await db.venue.create({ data: { name: "Zz Onedrive Testville Playhouse", type: "theatre" } });
    const v2 = await db.venue.create({ data: { name: "Zz Onedrive Otherplace Hall", type: "theatre" } });
    venues.push(v1.id, v2.id);
    await db.venueFolder.createMany({ data: [
      { itemId: `${tag}-1`, driveId: "d", name: "Zz Onedrive Testville", path: "UK › 1. REGIONAL THEATRES › Zz Onedrive Testville", depth: 3, webUrl: "https://example.test/f1" },
      { itemId: `${tag}-2`, name: "Zz Onedrive Otherplace", driveId: "d", path: "UK › 2. LONDON › Zz Onedrive Otherplace", depth: 3, webUrl: "https://example.test/f2" },
    ] });

    ok((await anon("/api/venues/onedrive")).status !== 200 && (await fl("/api/venues/onedrive")).status === 403, "signed-out and freelancers can't see it");
    ok((await anon("/api/venues/onedrive/run", { method: "POST", headers: { "x-cron-secret": "wrong" }, body: "{}" })).status === 401, "the background run needs the secret");
    const s = await json(await m("/api/venues/onedrive"));
    const sug = s.suggestions?.find(x => x.venue.id === v1.id);
    ok(s.configured === false && s.canSetLink === false && sug?.folder.itemId === `${tag}-1` && sug.score === 3, "staff see the suggested folder for a venue");
    ok((await m("/api/venues/onedrive", { method: "POST", body: JSON.stringify({ action: "confirm", pairs: [] }) })).status === 403, "staff without the Venues area can look but not link");
    ok((await a("/api/venues/onedrive", { method: "POST", body: JSON.stringify({ action: "index" }) })).status === 400, "reading folders says the Microsoft 365 app isn't set up");
    ok((await m("/api/venues/onedrive", { method: "PATCH", body: JSON.stringify({ link: "https://x.sharepoint.com/:f:/s/A/B" }) })).status === 403, "only admins change the library");
    ok((await a("/api/venues/onedrive", { method: "PATCH", body: JSON.stringify({ link: "https://example.test/x" }) })).status === 400, "a link that isn't SharePoint is refused");

    const one = await json(await m(`/api/venues/${v2.id}/onedrive`));
    ok(one.indexed === true && one.linked === null && one.suggestion?.itemId === `${tag}-2`, "a venue shows its suggested folder");
    const found = await json(await m(`/api/venues/${v2.id}/onedrive?q=Otherplace`));
    ok(found.folders?.length === 1 && found.folders[0].itemId === `${tag}-2`, "folders can be searched");
    ok((await fl(`/api/venues/${v2.id}/onedrive`)).status === 403, "freelancers can't link folders");

    // Confirm one from the list, link the other from its page
    const c = await json(await a("/api/venues/onedrive", { method: "POST", body: JSON.stringify({ action: "confirm", pairs: [{ venueId: v1.id, itemId: `${tag}-1` }] }) }));
    let r1 = await db.venue.findUnique({ where: { id: v1.id } });
    ok(c.linked === 1 && r1.oneDriveItemId === `${tag}-1` && r1.oneDrivePath?.includes("Testville") && r1.oneDriveUrl === "https://example.test/f1" && r1.oneDriveLinkedById === admin.id, "confirming a suggestion links the venue");
    const after = await json(await m("/api/venues/onedrive"));
    ok(!after.suggestions.some(x => x.venue.id === v1.id), "a linked venue leaves the suggestions");
    const bad = await json(await a("/api/venues/onedrive", { method: "POST", body: JSON.stringify({ action: "confirm", pairs: [{ venueId: v2.id, itemId: `${tag}-1` }] }) }));
    ok(bad.linked === 0 && bad.errors?.length === 1, "one folder can't be linked to two venues");
    ok((await a(`/api/venues/${v2.id}/onedrive`, { method: "POST", body: JSON.stringify({ action: "link", itemId: `${tag}-2` }) })).status === 200, "a venue is linked from its Documents tab");
    ok((await a(`/api/venues/${v2.id}/onedrive`, { method: "POST", body: JSON.stringify({ action: "sync" }) })).status === 400, "Sync now says the Microsoft 365 app isn't set up");
    ok((await a("/api/venues/onedrive", { method: "POST", body: JSON.stringify({ action: "syncAll", after: 0 }) })).status === 400 && (await m("/api/venues/onedrive", { method: "POST", body: JSON.stringify({ action: "syncAll" }) })).status === 403, "Sync all now: Microsoft 365 app not set up; staff without Venues can't");

    // A copied file can't be removed in the Hub; unlinking takes the copies away and leaves uploads
    const copied = await db.venueDocument.create({ data: { venueId: v2.id, name: "Spec.pdf", mime: "application/pdf", file: Buffer.from("%PDF").toString("base64"), sourceItemId: `${tag}-file`, sourceFolder: "1. Plans", sourceUrl: "https://example.test/file" } });
    const uploaded = await db.venueDocument.create({ data: { venueId: v2.id, name: "Mine.pdf", mime: "application/pdf", file: Buffer.from("%PDF").toString("base64") } });
    const docs = await json(await m(`/api/venues/${v2.id}/documents`));
    ok(docs.find(d => d.id === copied.id)?.sourceFolder === "1. Plans" && docs.find(d => d.id === uploaded.id)?.sourceItemId === null, "the document list says which files came from OneDrive");
    ok((await a(`/api/venue-documents/${copied.id}`, { method: "DELETE" })).status === 409, "a file from OneDrive can't be removed in the Hub");
    ok((await a(`/api/venues/${v2.id}/onedrive`, { method: "POST", body: JSON.stringify({ action: "unlink" }) })).status === 200, "a venue can be unlinked");
    const left = await db.venueDocument.findMany({ where: { venueId: v2.id } });
    r1 = await db.venue.findUnique({ where: { id: v2.id } });
    ok(left.length === 1 && left[0].id === uploaded.id && r1.oneDriveItemId === null, "unlinking removes the copied files and keeps uploads");
    ok((await a(`/api/venue-documents/${uploaded.id}`, { method: "DELETE" })).status === 200, "an uploaded file can still be removed");
  } finally {
    await db.venueDocument.deleteMany({ where: { venueId: { in: venues } } }).catch(() => {});
    await db.venue.deleteMany({ where: { id: { in: venues } } }).catch(() => {});
    await db.venueFolder.deleteMany({ where: { itemId: { startsWith: tag } } }).catch(() => {});
  }
});
