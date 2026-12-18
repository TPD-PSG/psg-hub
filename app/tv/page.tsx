// hub…/tv (18 Dec 2026, "make the links easier to type"): the short address to type on a TV. It shows a code
// to type in the Hub under TV screens. Built on the server with a plain reload every 5 seconds and no app code,
// because some TV browsers are too old to run it (Toby's office Toshiba showed "· · ·" for ever).
// /tv makes a code and moves to /tv?d=<the TV's secret>; that page shows the code and, once someone has typed
// it in, sends the TV to its screen. A small old-style script remembers the screen for next time where it can.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { collect, newPairing, pairingFor, showCode } from "@/lib/tvPairing";

export const metadata = { title: "PSG Hub screen", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const KEY = "psg-tv-link";
// Plain ES3-era script: forget the remembered screen on ?new=1, otherwise go straight to it
const remember = `try{var q=location.search;if(q.indexOf("new=1")>-1){localStorage.removeItem("${KEY}")}else{var t=localStorage.getItem("${KEY}");if(t&&/^tv_[A-Za-z0-9_-]{32}$/.test(t)){location.replace("/tv/"+t)}}}catch(e){}`;

export default async function TvPairPage({ searchParams }: { searchParams: Promise<{ d?: string; new?: string }> }) {
  const { d, new: fresh } = await searchParams;
  const again = fresh ? "&new=1" : "";
  if (!d || !/^[A-Za-z0-9_-]{32}$/.test(d)) redirect(`/tv?d=${(await newPairing()).device}${again}`);
  const state = await collect(d);
  if ("token" in state) redirect(`/tv/${state.token}`);
  const p = "gone" in state ? null : await pairingFor(d);
  if (!p) redirect(`/tv?d=${(await newPairing()).device}${again}`);

  return (
    <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "#05070d", color: "#c9cfdc", fontFamily: "Arial, Helvetica, sans-serif", textAlign: "center" }}>
      <meta httpEquiv="refresh" content="5" />
      <script dangerouslySetInnerHTML={{ __html: remember }} />
      <div style={{ paddingTop: "12vh" }}>
        <div style={{ fontSize: "3.2vw", color: "#fff", fontWeight: "bold" }}>Link this TV to the PSG Hub</div>
        <div style={{ fontSize: "13vw", fontWeight: "bold", letterSpacing: "0.08em", color: "#fff", margin: "3vh 0" }}>{showCode(p.code)}</div>
        <p style={{ fontSize: "2.1vw", width: "70%", margin: "0 auto", lineHeight: 1.4 }}>
          On your phone or computer, open the Hub, go to <b style={{ color: "#fff" }}>TV screens</b>, pick this screen and press <b style={{ color: "#fff" }}>Link a TV</b>. Type the code above and this TV will show the screen.
        </p>
        <p style={{ fontSize: "1.4vw", marginTop: "4vh", color: "#8a93a6" }}>The code changes every 15 minutes.</p>
        {/* Which browser the TV has, small, so we can tell if it's too old for the screen pages */}
        <p style={{ fontSize: "0.9vw", marginTop: "6vh", color: "#4a5163" }}>{((await headers()).get("user-agent") ?? "").slice(0, 200)}</p>
      </div>
    </div>
  );
}
