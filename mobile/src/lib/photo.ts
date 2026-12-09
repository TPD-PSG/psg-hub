import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { File } from "expo-file-system";

export type Photo = { uri: string; name: string; type: string };

/** Take a photo, or choose one from the phone (a receipt, certificate or ticket). */
export function pickPhoto(): Promise<Photo | null> {
  return new Promise((resolve) => {
    const go = async (camera: boolean) => {
      const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) { resolve(null); return; }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.7 };
      const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      const a = r.canceled ? null : r.assets[0];
      resolve(a ? { uri: a.uri, name: a.fileName ?? `photo-${Date.now()}.jpg`, type: a.mimeType ?? "image/jpeg" } : null);
    };
    Alert.alert("Add a photo", undefined, [
      { text: "Take a photo", onPress: () => go(true) },
      { text: "Choose from photos", onPress: () => go(false) },
      { text: "Cancel", style: "cancel", onPress: () => resolve(null) },
    ]);
  });
}

/** A form with a photo, for the Hub's upload routes. */
export function formWith(fields: Record<string, string>, photo: Photo, field = "file") {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  fd.append(field, new File(photo.uri) as unknown as Blob, photo.name);
  return fd;
}
