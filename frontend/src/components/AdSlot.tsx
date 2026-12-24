import React, { useEffect, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Button } from "@/src/components/ui";

import { useAuth } from "@/src/auth";
import { STORE_BADGE_IDS } from "@/src/badges";
import { fonts, makeStyles, radius, spacing } from "@/src/theme";

const CLIENT = process.env.EXPO_PUBLIC_ADSENSE_CLIENT;
const SLOTS = { feed: process.env.EXPO_PUBLIC_ADSENSE_SLOT_FEED, clips: process.env.EXPO_PUBLIC_ADSENSE_SLOT_CLIPS };
// In-feed ("fluid") units carry a layout key from AdSense; other units stay responsive.
const LAYOUT_KEYS: Record<string, string | undefined> = { feed: process.env.EXPO_PUBLIC_ADSENSE_LAYOUT_KEY_FEED };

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
  const adFree = !!user?.ad_free || !!user?.badges?.some((b) => STORE_BADGE_IDS.includes(b));
  return Platform.OS === "web" && !!CLIENT && !!SLOTS[placement] && !adFree;
}

// Reports when Google has no ad for this spot or an ad blocker stops it, so no empty box is left behind.
function AdUnit({ slot, layoutKey, onEmpty }: { slot: string; layoutKey?: string; onEmpty: () => void }) {
  const pushed = useRef(false);
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    loadAdSense();
    if (!pushed.current) {
      pushed.current = true;
      try {
        ((window as any).adsbygoogle = (window as any).adsbygoogle || []).push({});
      } catch {}
    }
    const el = ref.current;
    if (!el) return;
    const check = () => el.getAttribute("data-ad-status") === "unfilled" && onEmpty();
    const obs = new MutationObserver(check);
    obs.observe(el, { attributes: true, attributeFilter: ["data-ad-status"] });
    const t = setTimeout(() => {
      if (el.getAttribute("data-ad-status") !== "filled" && !el.querySelector("iframe")) onEmpty();
    }, 6000);
    return () => {
      obs.disconnect();
      clearTimeout(t);
    };
  }, [onEmpty]);
  return React.createElement("ins" as any, {
    ref,
    className: "adsbygoogle",
    style: { display: "block", width: "100%", minHeight: 120 },
    "data-ad-client": CLIENT,
    "data-ad-slot": slot,
    ...(layoutKey ? { "data-ad-format": "fluid", "data-ad-layout-key": layoutKey } : { "data-ad-format": "auto", "data-full-width-responsive": "true" }),
  });
}

export function AdSlot({ placement, testID, height }: { placement: keyof typeof SLOTS; testID: string; height?: number }) {
  const styles = useStyles();
  const router = useRouter();
  const show = useShowAds(placement);
  const [empty, setEmpty] = useState(false);
  const onEmpty = React.useCallback(() => setEmpty(true), []);
  if (!show) return null;
  if (empty) {
    // Clips pages must keep their full height for swiping, so show an ad-free offer instead of a blank page.
    if (!height) return null;
    return (
      <View style={[styles.promo, { height }]} testID={`${testID}-fallback`}>
        <Text style={styles.promoTitle}>GO AD-FREE</Text>
        <Text style={styles.promoText}>Own any Pro badge and you'll never see ads on Randevu.</Text>
        <Button testID={`${testID}-store`} label="Visit the Badge Store" onPress={() => router.push("/store")} />
      </View>
    );
  }
  return (
    <View style={[styles.wrap, height ? { height, margin: 0, marginHorizontal: 0, marginVertical: 0, borderRadius: 0, borderWidth: 0, justifyContent: "center" } : null]} testID={testID}>
      <Text style={styles.label}>SPONSORED</Text>
      <AdUnit slot={SLOTS[placement]!} layoutKey={LAYOUT_KEYS[placement]} onEmpty={onEmpty} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { marginHorizontal: spacing.lg, marginVertical: spacing.sm, padding: spacing.sm, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, gap: 4, overflow: "hidden" },
  promo: { alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.xl, backgroundColor: c.surface },
  promoTitle: { fontFamily: fonts.display, fontSize: 28, letterSpacing: 2, color: c.brandPrimary },
  promoText: { fontFamily: fonts.body, fontSize: 15, color: c.onSurfaceSecondary, textAlign: "center", maxWidth: 320 },
  label: { fontFamily: fonts.display, fontSize: 10, letterSpacing: 2, color: c.muted },
}));
