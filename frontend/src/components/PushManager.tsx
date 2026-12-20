import React, { useEffect } from "react";
import { Platform } from "react-native";
import { useRouter } from "expo-router";
import * as Notifications from "expo-notifications";
import * as Linking from "expo-linking";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { useAuth } from "@/src/auth";
import { registerForPush } from "@/src/push";
import { useToast } from "@/src/toast";

const WEEK = 7 * 24 * 60 * 60 * 1000;

// Registers the phone after sign-in / on every open, and opens the right screen when a push is tapped.
export function PushManager() {
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();

  useEffect(() => {
    if (Platform.OS === "web") return;
    const open = (data: Record<string, any>) => {
      const url = data?.deeplink || data?.action_url;
      if (!url) return;
      if (String(url).startsWith("http")) Linking.openURL(url);
      else router.push(url);
    };
    const tapSub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data || {}));
    Notifications.getLastNotificationResponseAsync()
      .then((r) => {
        if (r) open(r.notification.request.content.data || {});
      })
      .catch(() => {});
    return () => tapSub.remove();
  }, [router]);

  useEffect(() => {
    if (Platform.OS === "web" || !user) return;
    registerForPush();
    // Weekly nudge for people who turned notifications off
    (async () => {
      try {
        const { status, canAskAgain } = await Notifications.getPermissionsAsync();
        if (status !== "denied" || canAskAgain) return;
        const last = await AsyncStorage.getItem("pushNudgeAt");
        if (last && Date.now() - Number(last) <= WEEK) return;
        toast("Turn on notifications to hear about replies and squad messages", {
          type: "info",
          action: { label: "Open Settings", onPress: () => Linking.openSettings() },
        });
        await AsyncStorage.setItem("pushNudgeAt", String(Date.now()));
      } catch {
        // ignore
      }
    })();
  }, [user, toast]);

  return null;
}
