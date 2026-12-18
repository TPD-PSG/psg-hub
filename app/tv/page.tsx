// hub…/tv (18 Dec 2026, "make the links easier to type"): the short address to type on a TV. A TV linked
// before goes straight to its screen; otherwise it shows a code to type in the Hub under TV screens.
import TvPair from "./TvPair";

export const metadata = { title: "PSG Hub screen", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default function TvPairPage() {
  return <TvPair />;
}
