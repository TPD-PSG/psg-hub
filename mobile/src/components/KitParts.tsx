import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Button, T } from "@/components/ui";
import { api } from "@/lib/api";
import { dataUrl } from "@/lib/crew";
import { pickPhoto, type Photo } from "@/lib/photo";
import { theme } from "@/lib/theme";

// Pieces the rentals kit screens share (stage 7l): pass/fail buttons, picking damage photos, sending them.
const MAX_PHOTOS = 6;

export function PassFail({ value, onChange }: { value: boolean | null; onChange: (v: boolean) => void }) {
  const btn = (v: boolean, label: string, icon: keyof typeof Feather.glyphMap) => {
    const on = value === v;
    const fg = on ? (v ? theme.okText : theme.danger) : theme.text;
    return (
      <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(v)}
        style={{ flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderWidth: on ? 2 : 1, borderColor: on ? fg : theme.border, backgroundColor: on ? (v ? theme.okBg : "#FDE7E5") : theme.panel }}>
        <Feather name={icon} size={16} color={fg} />
        <T bold style={{ color: fg }}>{label}</T>
      </Pressable>
    );
  };
  return <View style={{ flexDirection: "row", gap: 8 }}>{btn(true, "Pass", "check")}{btn(false, "Fail", "x")}</View>;
}

export function PhotoPicker({ photos, setPhotos }: { photos: Photo[]; setPhotos: (p: Photo[]) => void }) {
  return (
    <>
      {photos.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {photos.map((p, i) => (
            <Pressable key={p.uri} accessibilityLabel="Take this photo off" onPress={() => setPhotos(photos.filter((_, j) => j !== i))}>
              <Image source={{ uri: p.uri }} style={{ width: 72, height: 72, borderRadius: 8 }} contentFit="cover" />
            </Pressable>
          ))}
        </View>
      )}
      {photos.length > 0 && <T small muted>Tap a photo to take it off.</T>}
      {photos.length < MAX_PHOTOS && <Button kind="secondary" icon="camera" label="Add a photo" onPress={async () => { const p = await pickPhoto(); if (p) setPhotos([...photos, p]); }} />}
    </>
  );
}

/** Send damage photos to the Hub, onto a repair or a checked-in unit (6 at a time at most). */
export const sendPhotos = async (photos: Photo[], target: { repairId?: number; hireUnitId?: number }) => {
  if (!photos.length) return;
  const sent = await Promise.all(photos.map(async (p) => ({ name: p.name, dataUrl: await dataUrl(p.uri, p.type) })));
  await api(`/api/rentals/photos`, { json: { ...target, photos: sent } });
};

