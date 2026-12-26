import React, { useCallback, useEffect, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { usePathname } from "expo-router";
import { useTheme } from "@/src/theme";

const WIDTH = 290;
const EDGE = 28;
const listeners = new Set<() => void>();
// Open the phone menu from anywhere (e.g. tapping the RANDEVU title).
export const openMenu = () => listeners.forEach((fn) => fn());

// Slide-in menu for phone-size screens: swipe in from the left edge, or call openMenu().
export function MobileDrawer({ children }: { children: (close: () => void) => React.ReactNode }) {
  const { colors } = useTheme();
  const pathname = usePathname();
  const x = useSharedValue(-WIDTH);
  const [mounted, setMounted] = useState(false);

  const open = useCallback(() => {
    setMounted(true);
    x.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) });
  }, [x]);
  const close = useCallback(() => {
    x.value = withTiming(-WIDTH, { duration: 200, easing: Easing.in(Easing.cubic) }, (done) => {
      if (done) runOnJS(setMounted)(false);
    });
  }, [x]);

  useEffect(() => {
    listeners.add(open);
    return () => void listeners.delete(open);
  }, [open]);
  useEffect(() => {
    if (mounted) close();
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (Platform.OS !== "web") return;
    let start: { x: number; y: number; from: number } | null = null;
    let dragging = false;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      const isOpen = x.value > -WIDTH + 1;
      if (isOpen || t.clientX <= EDGE) start = { x: t.clientX, y: t.clientY, from: isOpen ? x.value : -WIDTH };
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      if (!dragging) {
        if (Math.abs(t.clientY - start.y) > Math.abs(dx) + 4) {
          start = null; // vertical scroll wins
          return;
        }
        if (Math.abs(dx) < 8) return;
        dragging = true;
        setMounted(true);
      }
      if (e.cancelable) e.preventDefault();
      x.value = Math.max(-WIDTH, Math.min(0, start.from + dx));
    };
    const onEnd = () => {
      if (start && dragging) (x.value > -WIDTH * 0.6 ? open : close)();
      start = null;
      dragging = false;
    };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onEnd);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, [x, open, close]);

  const panel = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const shade = useAnimatedStyle(() => ({ opacity: ((x.value + WIDTH) / WIDTH) * 0.6 }));
  if (!mounted) return null;
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 100 }} pointerEvents="box-none">
      <Animated.View style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#000" }, shade]}>
        <Pressable testID="mobile-menu-backdrop" accessibilityLabel="Close menu" style={{ flex: 1 }} onPress={close} />
      </Animated.View>
      <Animated.View style={[{ position: "absolute", top: 0, bottom: 0, left: 0, width: WIDTH, backgroundColor: colors.surface, borderRightWidth: 1, borderRightColor: colors.divider }, panel]}>
        {children(close)}
      </Animated.View>
    </View>
  );
}
