import React, { useEffect, useState } from "react";
import { ActivityIndicator, LayoutChangeEvent, Pressable, ScrollView, Text, View } from "react-native";
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@/src/components/Icon";
import { Image } from "expo-image";
import { mediaUrl } from "@/src/api";

import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { sz, useScale } from "@/src/scale";
import { PressableScale } from "@/src/components/PressableScale";
import { TypewriterText } from "@/src/components/TypewriterText";
import { useAuth } from "@/src/auth";
import { useLayout } from "@/src/responsive";
import { currentPath } from "@/src/nextPath";

export const haptic = () => Haptics.selectionAsync().catch(() => {});

export function Avatar({ name, color, photo, size: base = 40, testID }: { name: string; color: string; photo?: string | null; size?: number; testID?: string }) {
  const { colors } = useTheme();
  const size = base * useScale();
  if (photo) {
    return (
      <Image
        testID={testID}
        source={{ uri: mediaUrl(photo) }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }}
        contentFit="cover"
        transition={200}
        cachePolicy="memory-disk"
        accessibilityLabel={`${name} profile picture`}
      />
    );
  }
  return (
    <View testID={testID} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontFamily: fonts.display, fontSize: size * 0.42, color: colors.onBrandPrimary }}>{name.slice(0, 2).toUpperCase()}</Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = "primary",
  loading,
  disabled,
  icon,
  testID,
  small,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost";
  loading?: boolean;
  disabled?: boolean;
  icon?: string;
  testID?: string;
  small?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const fg = variant === "primary" ? colors.onBrandPrimary : variant === "secondary" ? colors.onBrandSecondary : colors.onSurface;
  return (
    <PressableScale
      testID={testID}
      onPress={() => {
        haptic();
        onPress();
      }}
      disabled={disabled || loading}
      style={[
        styles.btn,
        small && styles.btnSmall,
        variant === "primary" && { backgroundColor: colors.brandPrimary },
        variant === "secondary" && { backgroundColor: colors.brandSecondary, borderColor: colors.brandTertiary, borderWidth: 1 },
        variant === "ghost" && { backgroundColor: colors.surfaceTertiary, borderColor: colors.border, borderWidth: 1 },
        (disabled || loading) && { opacity: 0.5 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon as any} size={small ? 16 : 18} color={fg} /> : null}
          <Text style={[styles.btnText, small && { fontSize: sz(14) }, { color: fg }]}>{label}</Text>
        </>
      )}
    </PressableScale>
  );
}

export function Chip({ label, selected, onPress, icon, testID }: { label: string; selected?: boolean; onPress?: () => void; icon?: string; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <PressableScale
      testID={testID}
      disabled={!onPress}
      onPress={() => {
        haptic();
        onPress?.();
      }}
      style={[styles.chip, selected ? { backgroundColor: colors.brandTertiary, borderColor: colors.brandPrimary } : null]}
    >
      {icon ? <Ionicons name={icon as any} size={13} color={selected ? colors.onBrandTertiary : colors.muted} /> : null}
      <Text style={[styles.chipText, { color: selected ? colors.onBrandTertiary : colors.onSurfaceTertiary }]}>{label}</Text>
    </PressableScale>
  );
}

export function Tag({ label, icon }: { label: string; icon?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.tag}>
      {icon ? <Ionicons name={icon as any} size={11} color={colors.onBrandTertiary} /> : null}
      <Text style={styles.tagText}>{label}</Text>
    </View>
  );
}

export function ChipRow({ children, testID }: { children: React.ReactNode; testID?: string }) {
  const styles = useStyles();
  return (
    <ScrollView testID={testID} horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chipRowContent}>
      {children}
    </ScrollView>
  );
}

export function Segmented({ options, value, onChange, testID }: { options: { key: string; label: string }[]; value: string; onChange: (k: string) => void; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [w, setW] = useState(0);
  const idx = Math.max(0, options.findIndex((o) => o.key === value));
  const x = useSharedValue(0);
  const segW = w / options.length;
  useEffect(() => {
    x.value = withSpring(idx * segW, { damping: 18, stiffness: 220 });
  }, [idx, segW, x]);
  const ind = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View testID={testID} style={styles.seg} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width - 8)}>
      {w > 0 && <Animated.View style={[styles.segInd, { width: segW }, ind]} />}
      {options.map((o) => (
        <Pressable
          key={o.key}
          testID={`${testID}-${o.key}`}
          style={styles.segItem}
          onPress={() => {
            haptic();
            onChange(o.key);
          }}
        >
          <Text style={[styles.segText, { color: o.key === value ? colors.onBrandPrimary : colors.muted }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// Phone-size guests have no sidebar, so headers offer the way in.
function GuestSignIn() {
  const { user, loading } = useAuth();
  const { desktop } = useLayout();
  const router = useRouter();
  const styles = useStyles();
  if (loading || user || desktop) return null;
  return (
    <PressableScale testID="header-signin-button" onPress={() => router.push({ pathname: "/login", params: { next: currentPath() } })} style={styles.guestSignIn}>
      <Text style={styles.guestSignInText}>SIGN IN</Text>
    </PressableScale>
  );
}

export function ScreenHeader({ title, kicker, right }: { title: string; kicker?: string; right?: React.ReactNode }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
      <Animated.View entering={FadeIn.duration(500)} style={{ flex: 1 }}>
        {kicker ? <Text style={styles.kicker}>{kicker}</Text> : null}
        <Text style={styles.headerTitle} testID="screen-title">
          {title}
        </Text>
      </Animated.View>
      {right ?? <GuestSignIn />}
    </View>
  );
}

export function StackHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <View style={[styles.stackHeader, { paddingTop: insets.top + spacing.xs }]}>
      <PressableScale testID="header-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={styles.iconBtn}>
        <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
      </PressableScale>
      <Text style={styles.stackTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={{ minWidth: sz(44), alignItems: "flex-end" }}>{right ?? <GuestSignIn />}</View>
    </View>
  );
}

export function Fab({ onPress, icon = "add", label, bottom, testID }: { onPress: () => void; icon?: string; label?: string; bottom: number; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Animated.View entering={FadeIn.delay(300)} style={[styles.fabWrap, { bottom }]}>
      <PressableScale
        testID={testID}
        onPress={() => {
          haptic();
          onPress();
        }}
        style={styles.fab}
      >
        <Ionicons name={icon as any} size={22} color={colors.onBrandPrimary} />
        {label ? <Text style={styles.fabText}>{label}</Text> : null}
      </PressableScale>
    </Animated.View>
  );
}

export function SkeletonCard() {
  const styles = useStyles();
  const o = useSharedValue(0.4);
  useEffect(() => {
    o.value = withRepeat(withSequence(withTiming(1, { duration: 700 }), withTiming(0.4, { duration: 700 })), -1);
  }, [o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View style={[styles.skel, a]}>
      <View style={{ flexDirection: "row", gap: spacing.md, alignItems: "center" }}>
        <View style={[styles.skelBlock, { width: sz(36), height: sz(36), borderRadius: sz(18) }]} />
        <View style={[styles.skelBlock, { width: sz(120), height: sz(12) }]} />
      </View>
      <View style={[styles.skelBlock, { width: "90%", height: 14, marginTop: spacing.lg }]} />
      <View style={[styles.skelBlock, { width: "70%", height: 14, marginTop: spacing.sm }]} />
    </Animated.View>
  );
}

export function EmptyState({ icon, title, text, action, testID }: { icon: string; title: string; text: string; action?: React.ReactNode; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Animated.View entering={FadeIn.duration(500)} style={styles.empty} testID={testID}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon as any} size={34} color={colors.brandPrimary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <TypewriterText text={text} style={styles.emptyText} />
      {action}
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  btn: {
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xl,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  btnSmall: { minHeight: 36, paddingHorizontal: spacing.lg },
  btnText: { fontFamily: fonts.display, fontSize: 17, letterSpacing: 0.8, textTransform: "uppercase" },
  chip: {
    height: 36,
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
  },
  chipText: { fontFamily: fonts.bodyMedium, fontSize: 13 },
  chipRow: { flexGrow: 0, height: 56 },
  chipRowContent: { gap: spacing.sm, paddingHorizontal: spacing.lg, alignItems: "center" },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
    backgroundColor: c.brandTertiary,
  },
  tagText: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 0.8, color: c.onBrandTertiary },
  seg: {
    flexDirection: "row",
    backgroundColor: c.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    padding: 4,
    height: 44,
  },
  segInd: { position: "absolute", top: 4, left: 4, bottom: 4, borderRadius: radius.sm, backgroundColor: c.brandPrimary },
  segItem: { flex: 1, alignItems: "center", justifyContent: "center" },
  segText: { fontFamily: fonts.display, fontSize: 15, letterSpacing: 1, textTransform: "uppercase" },
  header: { flexDirection: "row", alignItems: "flex-end", paddingHorizontal: spacing.lg, paddingBottom: spacing.md, backgroundColor: c.surface, gap: spacing.sm },
  kicker: { fontFamily: fonts.display, color: c.brandPrimary, fontSize: 13, letterSpacing: 2 },
  headerTitle: { fontFamily: fonts.display, color: c.onSurface, fontSize: 32, lineHeight: 36, letterSpacing: 0.5 },
  guestSignIn: { height: 34, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  guestSignInText: { fontFamily: fonts.display, fontSize: 14, letterSpacing: 1, color: c.onBrandPrimary },
  stackHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xs,
    backgroundColor: c.surface,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
  },
  stackTitle: { flex: 1, textAlign: "center", fontFamily: fonts.display, fontSize: 20, color: c.onSurface, letterSpacing: 0.5 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  fabWrap: { position: "absolute", right: spacing.lg },
  fab: {
    height: 56,
    minWidth: 56,
    borderRadius: 28,
    backgroundColor: c.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  fabText: { fontFamily: fonts.display, fontSize: 16, letterSpacing: 1, color: c.onBrandPrimary, textTransform: "uppercase" },
  skel: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.lg, marginHorizontal: spacing.lg, marginBottom: spacing.md },
  skelBlock: { backgroundColor: c.surfaceTertiary, borderRadius: radius.sm },
  empty: { alignItems: "center", paddingHorizontal: spacing.xxl, paddingVertical: spacing.xxxl, gap: spacing.md },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, borderWidth: 1, borderColor: c.brandPrimary, backgroundColor: c.brandSecondary, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface, textAlign: "center" },
  emptyText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: c.muted, textAlign: "center" },
}));
