import { useRef, useState } from "react";
import { Platform, Vibration, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Button, Field, T } from "@/components/ui";
import { assetCodeFrom } from "@/lib/assets";

// Scan asset labels one after another (stage 11b): out to a show, back, the stock check round and the
// tool cage. The camera stays on; the same label is ignored for a few seconds so one scan counts once.
// The A- number can be typed instead.
export function AssetScanner({ onCode, busy, label = "Scan labels" }: { onCode: (code: string) => Promise<boolean | void>; busy?: boolean; label?: string }) {
  const [camOn, setCamOn] = useState(false);
  const [perm, askPerm] = useCameraPermissions();
  const [typed, setTyped] = useState("");
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const working = useRef(false);

  const take = async (raw: string) => {
    const code = assetCodeFrom(raw);
    const now = Date.now();
    if (!code || working.current) return;
    if (last.current.code === code && now - last.current.at < 4000) return;
    last.current = { code, at: now };
    working.current = true;
    const ok = await onCode(code);
    working.current = false;
    if (Platform.OS !== "web") Vibration.vibrate(ok === false ? [0, 120, 80, 120] : 60);
  };

  const add = async () => { const v = typed; setTyped(""); last.current = { code: "", at: 0 }; await take(v); };

  const start = async () => {
    const p = perm?.granted ? perm : await askPerm();
    if (p.granted) setCamOn(true);
  };

  return (
    <>
      {camOn ? (
        <>
          <View style={{ height: 240, borderRadius: 8, overflow: "hidden" }}>
            <CameraView style={{ flex: 1 }} facing="back" onBarcodeScanned={(r) => take(r.data)} barcodeScannerSettings={{ barcodeTypes: ["qr", "code128", "code39"] }} />
          </View>
          <Button label="Stop the camera" kind="secondary" onPress={() => setCamOn(false)} />
        </>
      ) : <Button label={label} icon="camera" onPress={start} />}
      {perm && !perm.granted && !perm.canAskAgain && <T small muted>The camera is turned off for this app in the phone&apos;s Settings. You can type the A- number.</T>}
      <Field label="Or type the A- number" value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} placeholder="A-0123" returnKeyType="done" onSubmitEditing={() => { if (typed.trim()) add(); }} />
      <Button label="Add" kind="secondary" busy={busy} disabled={!typed.trim()} onPress={add} />
    </>
  );
}
