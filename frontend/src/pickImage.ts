import { Linking } from "react-native";
import * as ImagePicker from "expo-image-picker";

import { BACKEND_URL, getApiToken } from "@/src/api";
import { uploadForm } from "@/src/utils/upload";

type Toast = (msg: string, opts?: any) => void;

// Ask for photo access, let the user pick + crop a square image, upload it. Returns the stored path.
export async function pickAndUploadSquareImage(toast: Toast, why: string, aspect: [number, number] = [1, 1]): Promise<string | null> {
  const perm = await ImagePicker.getMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    if (!perm.canAskAgain) {
      toast(why, { type: "info", action: { label: "Open Settings", onPress: () => Linking.openSettings() } });
      return null;
    }
    const req = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!req.granted) {
      toast(why, { type: "info" });
      return null;
    }
  }
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect, quality: 0.8 });
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  const r = await uploadForm(`${BACKEND_URL}/api/upload`, {
    headers: { Authorization: `Bearer ${getApiToken()}` },
    files: { file: { uri: a.uri, name: a.fileName ?? "photo.jpg", mimeType: a.mimeType ?? "image/jpeg" } },
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data as any).detail ?? "Upload failed");
  return (data as any).path as string;
}
