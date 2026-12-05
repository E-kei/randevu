import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { api, User } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { TypewriterText } from "@/src/components/TypewriterText";
import { Button, StackHeader } from "@/src/components/ui";

export default function Verify() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { user, setUser } = useAuth();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const send = async () => {
    setError("");
    setBusy(true);
    try {
      await api("/auth/verify/send", { method: "POST" });
      setSent(true);
      toast("Code sent to your email", { type: "success" });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    setError("");
    if (code.length !== 6) return setError("Enter the 6-digit code from your email");
    setBusy(true);
    try {
      const u = await api<User>("/auth/verify/confirm", { method: "POST", body: { code } });
      setUser(u);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast("Verified! You can now post links and videos", { type: "success" });
      router.back();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (user?.verified) {
    return (
      <View style={styles.root}>
        <StackHeader title="Verification" />
        <View style={styles.center}>
          <Animated.View entering={ZoomIn.springify()} style={styles.badge}>
            <Ionicons name="shield-checkmark" size={40} color={colors.brandPrimary} />
          </Animated.View>
          <Text style={styles.title} testID="verify-done">
            You&apos;re verified
          </Text>
          <Text style={styles.lead}>Links and video posts are unlocked.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StackHeader title="Verification" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.xl, paddingBottom: insets.bottom + spacing.xl, gap: spacing.sm }}>
        <Animated.View entering={ZoomIn.springify()} style={styles.badge}>
          <Ionicons name="shield-half" size={36} color={colors.brandPrimary} />
        </Animated.View>
        <Text style={styles.title}>Verify to post links & videos</Text>
        <TypewriterText
          text="To keep the lobby safe from spam, we send a one-time code to your email. Verify once and you're set for good."
          style={styles.lead}
        />
        {sent ? (
          <Animated.View entering={FadeInDown} style={{ gap: spacing.sm }}>
            <Text style={styles.label}>6-DIGIT CODE</Text>
            <TextInput testID="verify-code-input" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" placeholder="000000" placeholderTextColor={colors.muted} style={styles.code} maxLength={6} autoFocus />
          </Animated.View>
        ) : null}
        {error ? (
          <Text style={styles.error} testID="verify-error">
            {error}
          </Text>
        ) : null}
        <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
          {sent ? (
            <>
              <Button testID="verify-confirm-button" label="Verify" loading={busy} onPress={confirm} />
              <Button testID="verify-resend-button" label="Resend code" variant="ghost" onPress={send} />
            </>
          ) : (
            <Button testID="verify-send-button" label="Email me a code" icon="mail" loading={busy} onPress={send} />
          )}
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm, padding: spacing.xl },
  badge: { width: 76, height: 76, borderRadius: 38, backgroundColor: c.brandSecondary, borderWidth: 1, borderColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 32, color: c.onSurface },
  lead: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.onSurfaceSecondary },
  label: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1.5, color: c.muted, marginTop: spacing.md },
  code: { height: 60, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, color: c.onSurface, fontFamily: fonts.display, fontSize: 26, letterSpacing: 10, textAlign: "center" },
  error: { color: c.error, fontFamily: fonts.bodyMedium, fontSize: 14 },
}));
