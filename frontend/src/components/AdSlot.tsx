import React, { useEffect, useRef } from "react";
import { Platform, Text, View } from "react-native";

import { useAuth } from "@/src/auth";
import { STORE_BADGE_IDS } from "@/src/badges";
import { fonts, makeStyles, radius, spacing } from "@/src/theme";

const CLIENT = process.env.EXPO_PUBLIC_ADSENSE_CLIENT;
const SLOTS = { feed: process.env.EXPO_PUBLIC_ADSENSE_SLOT_FEED, clips: process.env.EXPO_PUBLIC_ADSENSE_SLOT_CLIPS };

let scriptAdded = false;
function loadAdSense() {
  if (scriptAdded || typeof document === "undefined") return;
  scriptAdded = true;
  if (document.querySelector('script[src*="adsbygoogle.js"]')) return;
  const s = document.createElement("script");
  s.async = true;
  s.crossOrigin = "anonymous";
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${CLIENT}`;
  document.head.appendChild(s);
}

// Badge buyers browse ad-free.
export function useShowAds(placement: keyof typeof SLOTS) {
  const { user } = useAuth();
  const adFree = !!user?.badges?.some((b) => STORE_BADGE_IDS.includes(b));
  return Platform.OS === "web" && !!CLIENT && !!SLOTS[placement] && !adFree;
}

function AdUnit({ slot }: { slot: string }) {
  const pushed = useRef(false);
  useEffect(() => {
    loadAdSense();
    if (pushed.current) return;
    pushed.current = true;
    try {
      ((window as any).adsbygoogle = (window as any).adsbygoogle || []).push({});
    } catch {}
  }, []);
  return React.createElement("ins" as any, {
    className: "adsbygoogle",
    style: { display: "block", width: "100%", minHeight: 120 },
    "data-ad-client": CLIENT,
    "data-ad-slot": slot,
    "data-ad-format": "auto",
    "data-full-width-responsive": "true",
  });
}

export function AdSlot({ placement, testID, height }: { placement: keyof typeof SLOTS; testID: string; height?: number }) {
  const styles = useStyles();
  const show = useShowAds(placement);
  if (!show) return null;
  return (
    <View style={[styles.wrap, height ? { height, margin: 0, marginHorizontal: 0, marginVertical: 0, borderRadius: 0, borderWidth: 0, justifyContent: "center" } : null]} testID={testID}>
      <Text style={styles.label}>SPONSORED</Text>
      <AdUnit slot={SLOTS[placement]!} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { marginHorizontal: spacing.lg, marginVertical: spacing.sm, padding: spacing.sm, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, gap: 4, overflow: "hidden" },
  label: { fontFamily: fonts.display, fontSize: 10, letterSpacing: 2, color: c.muted },
}));
