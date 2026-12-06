// Runs once when the Hub's server starts (Next.js instrumentation). Marketing stage 1e (6 Dec 2026):
// every five minutes, send approved marketing posts whose time has come. Only on the live server
// (production); locally and in tests nothing is sent unless someone presses "Post due now".
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production" || process.env.MARKETING_POSTING === "off") return;
  const { runDuePosts } = await import("./lib/marketingPosting");
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await runDuePosts();
      if (r.posted || r.failed) console.log(`[marketing posting] posted ${r.posted}, failed ${r.failed}, waiting ${r.waiting}`);
    } catch (e) {
      console.error("[marketing posting]", e instanceof Error ? e.message : e);
    } finally {
      running = false;
    }
  };
  setTimeout(tick, 60e3);
  setInterval(tick, 5 * 60e3);
}
