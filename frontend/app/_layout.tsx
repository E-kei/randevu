import { QueryClientProvider } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { ActivityIndicator, LogBox, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";

import { ErrorBoundary } from "@/src/components/error-boundary";
import { queryClient } from "@/src/query-client";
import { AuthProvider, useAuth } from "@/src/auth";
import { api } from "@/src/api";
import { BadgeDef, setBadges } from "@/src/badges";

// Screens mount only after the saved login is restored, so their first requests carry the token.
function AuthReady({ children, fallback }: { children: React.ReactNode; fallback: React.ReactElement }) {
  const { loading } = useAuth();
  // Admin-edited badges: load once and re-render so names and icons stay current.
  const [, setBadgeVersion] = useState(0);
  useEffect(() => {
    api<BadgeDef[]>("/badges").then((b) => { setBadges(b); setBadgeVersion((v) => v + 1); }).catch(() => {});
  }, []);
  return loading ? fallback : <>{children}</>;
}
import { ToastProvider } from "@/src/toast";
import { SettingsProvider } from "@/src/settings";
import { useTheme } from "@/src/theme";
import { WebShell } from "@/src/components/WebShell";
import { GuestGate } from "@/src/components/GuestGate";
import { PushManager } from "@/src/components/PushManager";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

// Push: foreground display + Android channel at module scope, before any push arrives.
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
}
if (Platform.OS === "android") {
  Notifications.setNotificationChannelAsync("default", { name: "Default", importance: Notifications.AndroidImportance.MAX, sound: "default" }).catch(() => {});
}

// Disable logbox errors etc so that users can see the app
// and agent works as expected.
LogBox.ignoreAllLogs(true);

export default function RootLayout() {
  const { colors } = useTheme();
  const [loaded, fontError] = useFonts({
    "Rajdhani-Bold": require("../assets/fonts/Rajdhani-Bold.ttf"),
    "Rajdhani-SemiBold": require("../assets/fonts/Rajdhani-SemiBold.ttf"),
    "IBMPlexSans-Regular": require("../assets/fonts/IBMPlexSans-Regular.ttf"),
    "IBMPlexSans-Medium": require("../assets/fonts/IBMPlexSans-Medium.ttf"),
    "IBMPlexSans-SemiBold": require("../assets/fonts/IBMPlexSans-SemiBold.ttf"),
  });
  // A slow first font download must never block the app: continue on error or after 3s (fonts swap in when ready).
  const [fontWaitOver, setFontWaitOver] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setFontWaitOver(true), 3000);
    return () => clearTimeout(t);
  }, []);
  const ready = loaded || !!fontError || fontWaitOver;

  // One app level ErrorBoundary; a render crash shows a reload screen
  // instead of a blank app. GestureHandlerRootView must wrap the whole tree
  // or any gesture/swipe/drawer screen crashes in Expo Go.
  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: colors.surface }]}>
      <StatusBar style="light" />
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <KeyboardProvider>
            <AuthProvider>
              <SettingsProvider>
              <ToastProvider>
                {ready ? (
                  <AuthReady fallback={<View style={[styles.root, styles.center]}><ActivityIndicator color={colors.brandPrimary} /></View>}>
                  <WebShell>
                    <GuestGate />
                    <PushManager />
                    <Stack screenOptions={{ headerShown: false, animation: "slide_from_right", contentStyle: { backgroundColor: colors.surface } }}>
                      <Stack.Screen name="index" options={{ animation: "fade" }} />
                      <Stack.Screen name="login" options={{ animation: "fade" }} />
                      <Stack.Screen name="(tabs)" options={{ animation: "fade" }} />
                      <Stack.Screen name="compose" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
                    </Stack>
                  </WebShell>
                  </AuthReady>
                ) : (
                  <View style={[styles.root, styles.center]}>
                    <ActivityIndicator color={colors.brandPrimary} />
                  </View>
                )}
              </ToastProvider>
              </SettingsProvider>
            </AuthProvider>
          </KeyboardProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
});
