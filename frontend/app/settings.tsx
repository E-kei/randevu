import React, { useState } from "react";
import { Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@/src/components/Icon";

import { api, Author } from "@/src/api";
import { useAuth } from "@/src/auth";
import { useSettings } from "@/src/settings";
import { fonts, makeStyles, radius, spacing, typewriterPalette, TypewriterColor, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { SCALE_OPTIONS, setScale, useScale } from "@/src/scale";
import { PressableScale } from "@/src/components/PressableScale";
import { Sheet } from "@/src/components/Sheet";
import { TypewriterText } from "@/src/components/TypewriterText";
import { Avatar, Button, StackHeader } from "@/src/components/ui";

function Row({ icon, label, sub, onPress, danger, testID }: { icon: string; label: string; sub?: string; onPress: () => void; danger?: boolean; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <PressableScale testID={testID} scaleTo={0.98} onPress={onPress} style={styles.row}>
      <Ionicons name={icon as any} size={20} color={danger ? colors.error : colors.brandPrimary} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, danger && { color: colors.error }]}>{label}</Text>
        {sub ? <Text style={styles.rowSub}>{sub}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </PressableScale>
  );
}

export default function Settings() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { user, logout } = useAuth();
  const { typewriterColor, setTypewriterColor } = useSettings();
  const scale = useScale();
  const [previewKey, setPreviewKey] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [showBlocked, setShowBlocked] = useState(false);
  const blocked = useQuery({ queryKey: ["blocked"], queryFn: () => api<Author[]>("/users/me/blocked"), enabled: showBlocked });

  const pick = (c: TypewriterColor) => {
    setTypewriterColor(c);
    setPreviewKey((k) => k + 1);
  };

  const unblock = async (a: Author) => {
    try {
      await api(`/users/${a.id}/block`, { method: "POST" });
      blocked.refetch();
      qc.invalidateQueries({ queryKey: ["posts"] });
      toast(`@${a.username} unblocked`, { type: "success" });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
  };

  const deleteAccount = async () => {
    setBusy(true);
    setDeleteError("");
    try {
      await api("/users/me", { method: "DELETE", body: { password } });
      setDeleting(false);
      await logout();
      toast("Your account and content were deleted", { type: "success" });
      router.replace("/login");
    } catch (e: any) {
      setDeleteError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <StackHeader title="Settings" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl, gap: spacing.sm }}>
        {Platform.OS !== "web" ? (
          <>
            <Text style={styles.section}>DISPLAY SIZE</Text>
            <Animated.View entering={FadeInDown.springify().damping(18)} style={styles.card}>
              <Text style={styles.cardLabel}>Size of text, icons and buttons</Text>
              <View style={styles.sizeRow} testID="display-size-picker">
                {SCALE_OPTIONS.map((o) => {
                  const selected = scale === o.value;
                  return (
                    <Pressable key={o.value} testID={`display-size-${o.label.replace("%", "")}`} onPress={() => setScale(o.value)} style={[styles.sizeBtn, selected && styles.sizeBtnOn]}>
                      <Text style={[styles.sizeText, selected && { color: colors.onBrandPrimary }]}>{o.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.rowSub}>Smaller sizes fit more on screen. Applies across the whole app right away.</Text>
            </Animated.View>
          </>
        ) : null}

        <Text style={styles.section}>TYPING ANIMATION</Text>
        <Animated.View entering={FadeInDown.springify().damping(18)} style={styles.card}>
          <Text style={styles.cardLabel}>Text colour while typing</Text>
          <View style={styles.swatches} testID="typewriter-color-picker">
            {(Object.keys(typewriterPalette) as TypewriterColor[]).map((k) => {
              const selected = typewriterColor === k;
              return (
                <Pressable key={k} testID={`typewriter-color-${k}`} onPress={() => pick(k)} style={styles.swatchWrap}>
                  <View style={[styles.swatchRing, selected && { borderColor: typewriterPalette[k].color }]}>
                    <View style={[styles.swatch, { backgroundColor: typewriterPalette[k].color }]}>
                      {selected ? <Ionicons name="checkmark" size={16} color={colors.onBrandPrimary} /> : null}
                    </View>
                  </View>
                  <Text style={[styles.swatchLabel, selected && { color: colors.onSurface }]}>{typewriterPalette[k].label}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.preview}>
            <TypewriterText key={previewKey} id={`preview-${previewKey}`} text="Clutch 1v3 on the final round, the lobby went silent." style={styles.previewText} testID="typewriter-preview" />
          </View>
          <Text style={styles.rowSub}>Text types out at 315 words per minute. Long-press any text to show it all at once.</Text>
        </Animated.View>

        <Text style={styles.section}>ACCOUNT</Text>
        <Row
          testID="settings-verify-row"
          icon={user?.verified ? "shield-checkmark" : "shield-half"}
          label={user?.verified ? "Verified account" : "Verify your account"}
          sub={user?.verified ? "Links and videos unlocked" : "Email code to unlock links and videos"}
          onPress={() => router.push("/verify")}
        />
        <Row testID="settings-edit-profile-row" icon="create-outline" label="Edit profile" sub="Bio, games and platforms" onPress={() => router.push("/edit-profile")} />
        <Row testID="settings-blocked-row" icon="ban-outline" label="Blocked players" sub="Manage who you've blocked" onPress={() => setShowBlocked(true)} />
        {user?.role === "admin" ? <Row testID="settings-reports-row" icon="flag" label="Moderation queue" sub="Review reported content" onPress={() => router.push("/reports")} /> : null}
        <Row
          testID="settings-logout-row"
          icon="log-out-outline"
          label="Log out"
          onPress={async () => {
            await logout();
            router.replace("/login");
          }}
        />
        <Row testID="settings-delete-row" icon="trash-outline" label="Delete account" sub="Permanently remove your account and content" danger onPress={() => setDeleting(true)} />
      </ScrollView>

      <Sheet visible={deleting} onClose={() => { setDeleting(false); setPassword(""); setDeleteError(""); }} title="Delete your account?" testID="delete-account-sheet">
        <Text style={styles.warn}>This permanently deletes your profile, posts, clips, comments, squads and messages. It can&apos;t be undone.</Text>
        <TextInput testID="delete-password-input" value={password} onChangeText={setPassword} secureTextEntry={user?.has_password !== false} autoCapitalize="characters" placeholder={user?.has_password === false ? "Type DELETE to confirm" : "Enter your password to confirm"} placeholderTextColor={colors.muted} style={styles.input} />
        {deleteError ? (
          <Text style={styles.sheetError} testID="delete-error">
            {deleteError}
          </Text>
        ) : null}
        <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
          <Button testID="delete-confirm-button" label="Delete forever" loading={busy} disabled={!password} onPress={deleteAccount} />
          <Button testID="delete-cancel-button" label="Keep my account" variant="ghost" onPress={() => setDeleting(false)} />
        </View>
      </Sheet>

      <Sheet visible={showBlocked} onClose={() => setShowBlocked(false)} title="Blocked players" testID="blocked-sheet">
        {blocked.data?.length ? (
          blocked.data.map((a) => (
            <View key={a.id} style={styles.blockedRow}>
              <Avatar name={a.username} color={a.avatar_color} size={36} />
              <Text style={[styles.rowLabel, { flex: 1 }]}>@{a.username}</Text>
              <Button testID={`unblock-${a.id}`} small variant="ghost" label="Unblock" onPress={() => unblock(a)} />
            </View>
          ))
        ) : (
          <Text style={styles.rowSub}>{blocked.isLoading ? "Loading…" : "You haven't blocked anyone."}</Text>
        )}
      </Sheet>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  section: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 2, color: c.brandPrimary, marginTop: spacing.lg, marginBottom: spacing.xs },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.lg, gap: spacing.md },
  cardLabel: { fontFamily: fonts.bodySemi, fontSize: 15, color: c.onSurface },
  sizeRow: { flexDirection: "row", gap: spacing.sm },
  sizeBtn: { flex: 1, height: 48, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border },
  sizeBtnOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  sizeText: { fontFamily: fonts.display, fontSize: 18, letterSpacing: 1, color: c.onSurface },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  swatchWrap: { alignItems: "center", width: 56, gap: 4 },
  swatchRing: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  swatch: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  swatchLabel: { fontFamily: fonts.body, fontSize: 11, color: c.muted },
  preview: { backgroundColor: c.surfaceTertiary, borderRadius: radius.md, padding: spacing.md, minHeight: 72 },
  previewText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.onSurfaceSecondary },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.lg, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border },
  rowLabel: { fontFamily: fonts.bodySemi, fontSize: 15, color: c.onSurface },
  rowSub: { fontFamily: fonts.body, fontSize: 12, color: c.muted, marginTop: 2 },
  warn: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: c.onSurfaceSecondary, marginBottom: spacing.md },
  input: { height: 50, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.lg, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
  blockedRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm },
  sheetError: { fontFamily: fonts.bodyMedium, fontSize: 14, color: c.error, marginTop: spacing.sm },
}));
