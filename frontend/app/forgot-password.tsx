import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import Animated, { FadeInDown } from "react-native-reanimated";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, setApiToken, User } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { storage } from "@/src/utils/storage";
import { queryClient } from "@/src/query-client";
import { TypewriterText } from "@/src/components/TypewriterText";
import { Button, StackHeader } from "@/src/components/ui";

export default function ForgotPassword() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { setUser } = useAuth();
  const params = useLocalSearchParams<{ email?: string }>();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(params.email ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const sendCode = async () => {
    setError("");
    if (!email.trim()) return setError("Enter the email you signed up with");
    setBusy(true);
    try {
      await api("/auth/forgot", { method: "POST", body: { email: email.trim() } });
      setStep("code");
      toast("If that email has an account, a code is on its way", { type: "success" });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setError("");
    if (code.length !== 6) return setError("Enter the 6-digit code from your email");
    if (password.length < 8) return setError("New password needs at least 8 characters");
    setBusy(true);
    try {
      const r = await api<{ token: string; user: User }>("/auth/reset", { method: "POST", body: { email: email.trim(), code, new_password: password } });
      setApiToken(r.token);
      await storage.secureSet("auth_token", r.token);
      queryClient.clear();
      setUser(r.user);
      toast("Password updated. Welcome back!", { type: "success" });
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <StackHeader title="Reset password" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.xl, paddingBottom: insets.bottom + spacing.xl, gap: spacing.sm }}>
        <Text style={styles.title}>{step === "email" ? "Locked out?" : "Check your inbox"}</Text>
        <TypewriterText
          key={step}
          text={step === "email" ? "Enter your email and we'll send a 6-digit code to reset your password." : `We sent a code to ${email.trim()}. It expires in 15 minutes.`}
          style={styles.lead}
        />
        {step === "email" ? (
          <Animated.View entering={FadeInDown} style={{ gap: spacing.sm }}>
            <Text style={styles.label}>EMAIL</Text>
            <TextInput testID="forgot-email-input" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@email.com" placeholderTextColor={colors.muted} style={styles.input} />
          </Animated.View>
        ) : (
          <Animated.View entering={FadeInDown} style={{ gap: spacing.sm }}>
            <Text style={styles.label}>6-DIGIT CODE</Text>
            <TextInput testID="forgot-code-input" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" placeholder="000000" placeholderTextColor={colors.muted} style={[styles.input, styles.code]} maxLength={6} />
            <Text style={styles.label}>NEW PASSWORD</Text>
            <TextInput testID="forgot-new-password-input" value={password} onChangeText={setPassword} secureTextEntry placeholder="At least 8 characters" placeholderTextColor={colors.muted} style={styles.input} />
          </Animated.View>
        )}
        {error ? (
          <Text style={styles.error} testID="forgot-error">
            {error}
          </Text>
        ) : null}
        <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
          {step === "email" ? (
            <Button testID="forgot-send-code-button" label="Send code" loading={busy} onPress={sendCode} />
          ) : (
            <>
              <Button testID="forgot-reset-button" label="Set new password" loading={busy} onPress={reset} />
              <Button testID="forgot-resend-button" label="Resend code" variant="ghost" onPress={sendCode} />
            </>
          )}
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  title: { fontFamily: fonts.display, fontSize: 32, color: c.onSurface },
  lead: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.onSurfaceSecondary, marginBottom: spacing.md },
  label: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1.5, color: c.muted, marginTop: spacing.sm },
  input: { height: 50, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.lg, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
  code: { fontFamily: fonts.display, fontSize: 26, letterSpacing: 10, textAlign: "center", height: 60 },
  error: { color: c.error, fontFamily: fonts.bodyMedium, fontSize: 14 },
}));
