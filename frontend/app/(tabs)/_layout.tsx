import React from "react";
import { Platform } from "react-native";
import { Redirect, Tabs } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { Ionicons } from "@/src/components/Icon";

import { useAuth } from "@/src/auth";
import { usesNativeTabs } from "@/src/navigation";
import { isWeb, useLayout } from "@/src/responsive";
import { useScale } from "@/src/scale";
import { fonts, useTheme } from "@/src/theme";

export default function TabsLayout() {
  const { user, loading } = useAuth();
  const { colors } = useTheme();
  const { desktop } = useLayout();
  const scale = useScale();
  // The phone app is sign-in first; the website lets visitors browse before signing in.
  if (!isWeb && !loading && !user) return <Redirect href="/login" />;

  if (usesNativeTabs) {
    return (
      <NativeTabs tintColor={colors.brandPrimary}>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon sf="house.fill" />
          <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="forum">
          <NativeTabs.Trigger.Icon sf="bubble.left.and.bubble.right.fill" />
          <NativeTabs.Trigger.Label>Forum</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="clips">
          <NativeTabs.Trigger.Icon sf="play.rectangle.fill" />
          <NativeTabs.Trigger.Label>Clips</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="arena">
          <NativeTabs.Trigger.Icon sf="trophy.fill" />
          <NativeTabs.Trigger.Label>Arena</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  }

  const icon = (name: string) =>
    function TabIcon({ color, focused }: { color: string; focused: boolean }) {
      return <Ionicons name={(focused ? name : `${name}-outline`) as any} size={22} color={color} />;
    };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: desktop
          ? { display: "none" }
          : {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              ...(Platform.OS === "web" ? { height: 64 } : {}),
            },
        tabBarItemStyle: { alignSelf: "center" },
        tabBarLabelStyle: { fontFamily: fonts.display, fontSize: 12 * scale, letterSpacing: 0.8 * scale },
        sceneStyle: { backgroundColor: colors.surface },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: icon("home"), tabBarButtonTestID: "tab-home" } as any} />
      <Tabs.Screen name="forum" options={{ title: "Forum", tabBarIcon: icon("chatbubbles"), tabBarButtonTestID: "tab-forum" } as any} />
      <Tabs.Screen name="clips" options={{ title: "Clips", tabBarIcon: icon("play-circle"), tabBarButtonTestID: "tab-clips" } as any} />
      <Tabs.Screen name="arena" options={{ title: "Arena", tabBarIcon: icon("trophy"), tabBarButtonTestID: "tab-arena" } as any} />
    </Tabs>
  );
}
