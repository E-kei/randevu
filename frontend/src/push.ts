import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";

import { api } from "@/src/api";

// Register this phone for push after sign-in and on every app open (tokens rotate).
// Push is delivered only on published iOS/Android builds, not in Expo Go or on the website.
export async function registerForPush() {
  if (Platform.OS === "web" || !Device.isDevice) return;
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== "granted") return; // never block the app on a denial
    const token = await Notifications.getDevicePushTokenAsync();
    await api("/register-push", { method: "POST", body: { platform: Platform.OS, device_token: String(token.data) } });
  } catch {
    // Expo Go / preview: push is not available; ignore quietly
  }
}
