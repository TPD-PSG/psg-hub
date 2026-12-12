import { run } from "./lib.mjs";
import { clientIp } from "../lib/clientIp.ts";
import { sameSecret } from "../lib/sameSecret.ts";
import { seal, unseal, isSealed } from "../lib/privateSeal.ts";
import { runCsv } from "../lib/storageBillingCore.ts";
import { privateAddress } from "../lib/marketingCompetitorCore.ts";

// Round 5 audit, step 4 (13 Dec 2026): hardening. The real caller address, constant-time secrets, private
// details on their own key, CSV formulas, private addresses, SVG pictures.
export default () => run("hardening", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const h = o => ({ get: k => o[k] ?? null });
  ok(clientIp(h({ "x-forwarded-for": "1.2.3.4, 9.9.9.9" })) === "9.9.9.9", "a made-up address at the front of X-Forwarded-For is ignored: the one Railway added counts");
  ok(clientIp(h({ "x-real-ip": "8.8.8.8", "x-forwarded-for": "1.2.3.4" })) === "8.8.8.8" && clientIp(h({})) === "unknown", "X-Real-IP comes first; nothing at all is 'unknown'");
  ok(sameSecret("abc123", "abc123") && !sameSecret("abc124", "abc123") && !sameSecret("", "") && !sameSecret("x", undefined), "scheduled-job secrets: right, wrong and missing");

  // Private details on their own key
  const before = { a: process.env.AUTH_SECRET, k: process.env.PRIVATE_SEAL_KEY };
  try {
    process.env.AUTH_SECRET = "zz-example-auth-secret-0123456789";
    delete process.env.PRIVATE_SEAL_KEY;
    const old = seal("12345678", "supplier-bank");
    ok(old.startsWith("s1.") && unseal(old, "supplier-bank") === "12345678", "with no PRIVATE_SEAL_KEY, values seal as before");
    process.env.PRIVATE_SEAL_KEY = "zz-example-private-seal-key-987654321";
    const nu = seal("12345678", "supplier-bank");
    ok(nu.startsWith("s2.") && isSealed(nu) && unseal(nu, "supplier-bank") === "12345678", "with PRIVATE_SEAL_KEY set, new values use it");
    ok(unseal(old, "supplier-bank") === "12345678", "older values still open (until they're moved over)");
    process.env.AUTH_SECRET = "zz-a-different-auth-secret-000000000";
    ok(unseal(nu, "supplier-bank") === "12345678", "changing AUTH_SECRET no longer blanks values on the new key");
  } finally {
    if (before.a === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = before.a;
    if (before.k === undefined) delete process.env.PRIVATE_SEAL_KEY; else process.env.PRIVATE_SEAL_KEY = before.k;
  }

  const csv = runCsv([{ party: "=HYPERLINK(\"http://x\")", kind: "invoice", lines: [{ description: "+cmd", quantity: 1, unitPrice: 10, amount: 10 }] }]);
  ok(csv.includes("'=HYPERLINK") && csv.includes("'+cmd"), "storage billing CSV: a name starting = or + stays text in Excel");
  ok(["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "::1", "fd00::1", "::ffff:10.0.0.1", "100.64.0.1"].every(privateAddress) && !["8.8.8.8", "151.101.1.1", "2a00:1450::1"].some(privateAddress), "private and local addresses are spotted after looking the name up");
});
