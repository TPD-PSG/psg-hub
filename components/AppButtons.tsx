// The App Store and Google Play buttons for PSG Hub and/or TWS Hub (phone apps stage 10), on the
// public Get the app page and the web crew app. An app with no store links yet says so.
import { APP_NAME, type AppName, type StoreLinks } from "@/lib/appSwitchoverCore";

export default function AppButtons({ apps, links, light }: { apps: AppName[]; links: StoreLinks; light?: boolean }) {
  const box = light ? { background: "#fff", border: "1px solid #dfe2e7", color: "#1a1d21" } : { background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.15)", color: "#fff" };
  const btn = { display: "block", textAlign: "center" as const, background: "#0d1266", color: "#fff", border: "1px solid #3b4bb5", borderRadius: 8, padding: "12px 16px", fontWeight: 600, textDecoration: "none" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {apps.map(a => {
        const l = links[a];
        return (
          <section key={a} style={{ ...box, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{APP_NAME[a]}</h2>
            {l.ios && <a href={l.ios} style={btn}>App Store (iPhone)</a>}
            {l.android && <a href={l.android} style={btn}>Google Play (Android)</a>}
            {!l.ios && !l.android && <p style={{ margin: 0, fontSize: 14, opacity: 0.75 }}>Not in the stores yet. We&apos;ll let you know when it is.</p>}
          </section>
        );
      })}
    </div>
  );
}
