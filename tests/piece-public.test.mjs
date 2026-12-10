import crypto from "crypto";
import { run } from "./lib.mjs";
import { parseScan } from "../lib/twsAppCore.ts";
import { piecePublicUrl, readPieceKind, validToken } from "../lib/piecePublicCore.ts";

// A scenery label's no-login page (10 Dec 2026): anyone scanning a piece's label sees the piece, its build
// and assembly drawings and its safety certificates (rigging, fire safety, the build's FR certificates)
// without signing in. The link carries a random token per piece; references stay private; nothing of
// another piece or build can be reached with it. Own test data (example.test), removed at the end.
export default () => run("piece-public", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── Rules ───────────────────────────────────────────────────────────────
  const t = "AbCdEfGhIjKlMnOpQrStUv";
  ok(piecePublicUrl("https://hub.example.test/", t) === `https://hub.example.test/piece/${t}`, "a scenery label's QR holds the piece's no-login page");
  const sc = parseScan(`https://hub.example.test/piece/${t}`);
  ok(sc?.kind === "token" && sc.token === t && parseScan("https://hub.example.test/spaces/tws/jobs/1/stage/packaged#part-2")?.kind === "part", "the TWS app reads new labels and older ones");
  ok(validToken(t) && !validToken("12") && !validToken("../etc/passwd-xxxxxxxxxxxx"), "only a proper token is looked up");
  ok(readPieceKind("assembly") === "assembly" && readPieceKind("fire") === "fire" && readPieceKind("script") === null, "a file is a build or assembly drawing, a rigging or fire safety certificate, or a reference");

  const tag = crypto.randomBytes(4).toString("hex");
  const made = [];
  try {
    const ws = await db.entity.create({ data: { name: `ZZ Workshop ${tag}`, slug: `zz-pp-${tag}`, hasSpace: true, spaceKind: "workshop" } });
    made.push(ws.id);
    const job = await db.job.create({ data: { number: `ZZ-PP-${tag}`, title: `ZZ Coffin ${tag}`, entityId: ws.id, jobType: "workshop", stage: "packaged", status: "active" } });
    const pm = users.find(u => u.role === "member");
    await db.job.update({ where: { id: job.id }, data: { pmUserId: pm.id } });
    pm.name = (await db.user.findUnique({ where: { id: pm.id } })).name;
    await db.staffProfile.create({ data: { entityId: ws.id, name: pm.name, email: pm.email, phone: "01782 000000" } });
    const part = await db.buildPart.create({ data: { jobId: job.id, label: `ZZ Lid ${tag}` } });
    const other = await db.buildPart.create({ data: { jobId: job.id, label: `ZZ Base ${tag}` } });
    await db.piecePackage.create({ data: { partId: part.id, itemNumber: 3, weightKg: 56, loadingPosition: "Truck 1 nose" } });
    const file = (partId, kind, name, extra = {}) => db.pieceFile.create({ data: { partId, kind, name, mime: "application/pdf", size: 4, data: "dGVzdA==", ...extra } });
    const asm = await file(part.id, "assembly", "Lid assembly.pdf");
    const rig = await file(part.id, "rigging", "Lid rigging cert.pdf", { expiresAt: new Date(Date.now() - 86_400_000) });
    const ref = await file(part.id, "reference", "Private reference.pdf");
    const otherDraw = await file(other.id, "drawing", "Base drawing.pdf");
    const jf = await db.jobFile.create({ data: { jobId: job.id, kind: "certificate", name: "FR MDF.pdf", mime: "application/pdf", size: 4, data: "dGVzdA==" } });
    const fr = await db.frCertificate.create({ data: { jobId: job.id, title: "18mm FR MDF", standard: "BS 476-7", fileId: jf.id } });

    // Printing the labels gives each piece its token, once
    const admin = await login(users.find(u => u.role === "admin").email);
    const lp = await admin(`/spaces/${ws.slug}/jobs/${job.id}/labels`);
    const tok = (await db.buildPart.findUnique({ where: { id: part.id } }))?.publicToken;
    ok(lp.status === 200 && !!tok && validToken(tok), "printing the scenery labels gives the piece its own random link");
    await admin(`/spaces/${ws.slug}/jobs/${job.id}/labels`);
    ok((await db.buildPart.findUnique({ where: { id: part.id } }))?.publicToken === tok, "reprinting keeps the same link, so printed labels keep working");

    // Signed out: the page and its files
    const page = await anon(`/piece/${tok}`);
    const html = await page.text();
    const missing = [part.label, "56", "Lid assembly", "Lid rigging cert", "18mm FR MDF"].filter(x => !html.includes(x));
    ok(page.status === 200 && missing.length === 0, `signed out, the page shows the piece, weight, drawings and certificates${missing.length ? ` (missing: ${missing.join(", ")}; status ${page.status})` : ""}`);
    ok(!html.includes("Private reference") && !html.includes("Base drawing"), "but not its private references, nor another piece's drawings");
    ok(html.includes("Assembly drawings") && html.includes("Fire safety certificates") && !html.includes("Build drawings"), "only sections with something in them show");
    ok(html.includes(pm.name) && html.includes("Project manager") && html.includes(`tel:${"01782000000"}`) && html.includes(`mailto:${pm.email}`), "the build's project manager can be called or emailed");
    ok(html.includes("Expired"), "an expired certificate says so");
    ok(!html.includes("Open this piece in the Hub"), "the link into the Hub is for signed-in staff only");
    ok((await anon(`/api/piece-public/${tok}/files/${asm.id}`)).status === 200 && (await anon(`/api/piece-public/${tok}/files/${rig.id}`)).status === 200, "signed out, its drawings and certificates open");
    ok((await anon(`/api/piece-public/${tok}/files/${ref.id}`)).status === 404, "a private reference doesn't");
    ok((await anon(`/api/piece-public/${tok}/files/${otherDraw.id}`)).status === 404, "nor another piece's file through this piece's link");
    ok((await anon(`/api/piece-public/${tok}/certs/${fr.id}`)).status === 200, "the build's FR certificates open");
    ok((await anon(`/api/piece-public/AbCdEfGhIjKlMnOpQrStUvWx/files/${asm.id}`)).status === 404, "a made-up link opens nothing");
    ok((await anon(`/api/piece-files/${asm.id}`)).status !== 200, "the Hub's own file links still need a sign-in");
    const nope = await (await anon("/piece/AbCdEfGhIjKlMnOpQrStUvWx")).text();
    ok(nope.includes("isn&#x27;t in use") || nope.includes("isn't in use"), "an unknown link says the label isn't in use");
    const staff = await (await admin(`/piece/${tok}`)).text();
    ok(staff.includes("Open this piece in the Hub"), "signed-in staff get a link to the piece in the Hub");

    await db.job.update({ where: { id: job.id }, data: { status: "cancelled" } });
    ok((await anon(`/api/piece-public/${tok}/files/${asm.id}`)).status === 404, "a cancelled build's labels stop showing anything");
  } finally {
    await db.job.deleteMany({ where: { entityId: { in: made } } }).catch(() => {});
    await db.staffProfile.deleteMany({ where: { entityId: { in: made } } }).catch(() => {});
    await db.entity.deleteMany({ where: { id: { in: made } } }).catch(() => {});
  }
});
