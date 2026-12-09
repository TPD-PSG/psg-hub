import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { T } from "@/components/ui";
import { toBase64 } from "@/lib/outbox";
import { theme } from "@/lib/theme";

// A box to sign in with a finger (stage 4, the CDM toolbox talk). Gives back the signature as a picture
// (an SVG data: URL), the same kind of thing the QR sign-off form keeps.
const W = 320, H = 150;

export function SignatureBox({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const [lines, setLines] = useState<string[]>([]);
  const all = useRef<string[]>([]);
  const report = useRef(onChange);
  useEffect(() => { report.current = onChange; }, [onChange]);
  const current = useRef("");
  const [live, setLive] = useState("");
  const size = useRef({ w: W, h: H });
  const pt = (x: number, y: number) => `${Math.round((x / size.current.w) * W)},${Math.round((y / size.current.h) * H)}`;

  const finish = (all: string[]) => {
    if (!all.length) return report.current(null);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#fff"/>${all.map((d) => `<path d="${d}" fill="none" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`).join("")}</svg>`;
    report.current(`data:image/svg+xml;base64,${toBase64(new TextEncoder().encode(svg).buffer as ArrayBuffer)}`);
  };

  type Touch = { nativeEvent: { locationX: number; locationY: number } };
  const start = (e: Touch) => { current.current = `M${pt(e.nativeEvent.locationX, e.nativeEvent.locationY)}`; setLive(current.current); };
  const move = (e: Touch) => { current.current += ` L${pt(e.nativeEvent.locationX, e.nativeEvent.locationY)}`; setLive(current.current); };
  const end = () => {
    if (!current.current) return;
    const d = current.current.includes("L") ? current.current : `${current.current} l0.1,0.1`;
    current.current = ""; setLive("");
    all.current = [...all.current, d];
    setLines(all.current);
    finish(all.current);
  };

  return (
    <View style={{ gap: 6 }}>
      <View onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
        onResponderGrant={start} onResponderMove={move} onResponderRelease={end} onResponderTerminate={end}
        onLayout={(e) => { size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }}
        style={{ height: H, borderWidth: 1, borderColor: theme.border, borderRadius: 10, backgroundColor: "#fff", overflow: "hidden" }}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          {[...lines, live].filter(Boolean).map((d, i) => <Path key={i} d={d} stroke="#0f172a" strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
        </Svg>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <T small muted>Sign with your finger</T>
        {lines.length > 0 && <Pressable onPress={() => { all.current = []; setLines([]); onChange(null); }}><T small bold style={{ color: theme.primary }}>Clear</T></Pressable>}
      </View>
    </View>
  );
}
