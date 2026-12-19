import React, { useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@/src/components/Icon";

import { api } from "@/src/api";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { sz } from "@/src/scale";
import { useToast } from "@/src/toast";
import { Button, Chip } from "@/src/components/ui";

export function Sheet({ visible, onClose, title, children, testID }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode; testID?: string }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View entering={FadeIn.duration(200)} style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onClose} testID={`${testID}-backdrop`} />
        <Animated.View entering={SlideInDown.springify().damping(20)} style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]} testID={testID}>
          <View style={styles.handle} />
          <Text style={styles.title}>{title}</Text>
          {children}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

export function SheetRow({ icon, label, onPress, danger, testID }: { icon: string; label: string; onPress: () => void; danger?: boolean; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceTertiary }]}>
      <Ionicons name={icon as any} size={20} color={danger ? colors.error : colors.onSurface} />
      <Text style={[styles.rowText, danger && { color: colors.error }]}>{label}</Text>
    </Pressable>
  );
}

const REASONS = [
  { key: "spam", label: "Spam" },
  { key: "harassment", label: "Harassment or hate" },
  { key: "inappropriate", label: "Inappropriate content" },
  { key: "cheating", label: "Cheating or scam" },
  { key: "other", label: "Something else" },
] as const;

type Target = { type: "post" | "user" | "comment"; id: string; userId: string; username: string };

/** Overflow menu for a post / user: report + block, required for App Store UGC rules. */
export function ModerationSheet({ target, onClose, onBlocked }: { target: Target | null; onClose: () => void; onBlocked?: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const [mode, setMode] = useState<"menu" | "report">("menu");
  const [reason, setReason] = useState<string>("spam");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [reportError, setReportError] = useState("");

  const close = () => {
    setMode("menu");
    setDetails("");
    setReportError("");
    onClose();
  };

  const report = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await api("/reports", { method: "POST", body: { target_type: target.type, target_id: target.id, reason, details } });
      toast("Thanks, our moderators will review it", { type: "success" });
      close();
    } catch (e: any) {
      setReportError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const block = async () => {
    if (!target) return;
    try {
      const r = await api<{ blocked: boolean }>(`/users/${target.userId}/block`, { method: "POST" });
      qc.invalidateQueries({ queryKey: ["posts"] });
      qc.invalidateQueries({ queryKey: ["user", target.userId] });
      qc.invalidateQueries({ queryKey: ["comments"] });
      toast(r.blocked ? `@${target.username} blocked. You won't see their posts.` : `@${target.username} unblocked`, { type: "success" });
      close();
      onBlocked?.();
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
  };

  return (
    <Sheet visible={!!target} onClose={close} title={mode === "menu" ? "Options" : `Report ${target?.type ?? ""}`} testID="moderation-sheet">
      {mode === "menu" ? (
        <View>
          <SheetRow testID="moderation-report" icon="flag-outline" label={target?.type === "user" ? `Report @${target?.username}` : "Report this post"} onPress={() => setMode("report")} />
          <SheetRow testID="moderation-block" icon="ban-outline" label={`Block @${target?.username ?? ""}`} danger onPress={block} />
          <SheetRow testID="moderation-cancel" icon="close" label="Cancel" onPress={close} />
        </View>
      ) : (
        <View style={{ gap: spacing.md }}>
          <View style={styles.reasons}>
            {REASONS.map((r) => (
              <Chip key={r.key} testID={`report-reason-${r.key}`} label={r.label} selected={reason === r.key} onPress={() => setReason(r.key)} />
            ))}
          </View>
          <TextInput
            testID="report-details-input"
            value={details}
            onChangeText={setDetails}
            placeholder="Add details (optional)"
            placeholderTextColor={colors.muted}
            style={styles.input}
            multiline
            maxLength={500}
          />
          {reportError ? (
            <Text style={{ fontFamily: fonts.bodyMedium, fontSize: sz(14), color: colors.error }} testID="report-error">
              {reportError}
            </Text>
          ) : null}
          <Button testID="report-submit-button" label="Send report" loading={busy} onPress={report} />
        </View>
      )}
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { flex: 1, backgroundColor: c.overlay, justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surfaceSecondary, borderTopLeftRadius: radius.lg * 2, borderTopRightRadius: radius.lg * 2, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, borderTopWidth: 1, borderColor: c.border },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: c.borderStrong, marginBottom: spacing.md },
  title: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface, marginBottom: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 52, paddingHorizontal: spacing.sm, borderRadius: radius.md },
  rowText: { fontFamily: fonts.bodyMedium, fontSize: 16, color: c.onSurface },
  reasons: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  input: { minHeight: 80, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, padding: spacing.md, color: c.onSurface, fontFamily: fonts.body, fontSize: 15, textAlignVertical: "top" },
}));
