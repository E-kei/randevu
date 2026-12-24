import React, { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown } from "react-native-reanimated";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/src/auth";
import { fonts, images, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { TypewriterText } from "@/src/components/TypewriterText";
import { Button, Chip } from "@/src/components/ui";
import { GAMES } from "@/src/games";
import { isWeb, useLayout } from "@/src/responsive";
import { Ionicons } from "@/src/components/Icon";
import { ColorPicker } from "@/src/components/ColorPicker";
import { safeNext, saveNext, takeNext } from "@/src/nextPath";

export default function Login() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, login, register, googleSignIn } = useAuth();
  const [gBusy, setGBusy] = useState(false);
  const [mode, setMode] = useState<"login" | "register">(useLocalSearchParams<{ mode?: string }>().mode === "register" ? "register" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [games, setGames] = useState<string[]>([]);
  const [color, setColor] = useState<string | null>(null);
  const params = useLocalSearchParams<{ next?: string; mode?: string }>();
  // Destination after sign-in: ?next=… or the one saved before the Google redirect.
  const [next] = useState(() => safeNext(params.next) ?? (isWeb ? takeNext() : null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { desktop } = useLayout();

  if (user) return <Redirect href={(next ?? "/(tabs)") as any} />;

  const submit = async () => {
    setError("");
    if (!email || !password || (mode === "register" && !username)) {
      setError("Fill in every field to continue");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") await login(email, password);
      else await register(username, email, password, games, color);
      router.replace((next ?? "/(tabs)") as any);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setError("");
    setGBusy(true);
    try {
      if (isWeb) saveNext(next);
      await googleSignIn(); // on success auth state changes and this screen redirects
    } catch (e: any) {
      setError(e.message ?? "Google sign-in failed, please try again");
    } finally {
      setGBusy(false);
    }
  };

  return (
    <View style={[styles.root, desktop && styles.deskRoot]}>
      {desktop ? (
        <View style={styles.deskHero}>
          <Image source={{ uri: images.neonSetup }} style={styles.heroImg} contentFit="cover" transition={500} />
          <LinearGradient colors={[colors.scrimClear, colors.surface]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.heroImg} />
          <Text style={[styles.logo, { fontSize: 72 }]} testID="app-logo">
            RANDE<Text style={{ color: colors.brandPrimary }}>VU</Text>
          </Text>
          <TypewriterText text="Your squad, your clips, your scene. Find gamers, share plays, and stay locked in." style={[styles.tagline, { fontSize: 20, lineHeight: 30, maxWidth: 520 }]} delay={500} />
        </View>
      ) : null}
      <KeyboardAwareScrollView bottomOffset={24} style={desktop ? styles.deskForm : undefined} contentContainerStyle={[{ paddingBottom: insets.bottom + spacing.xl }, desktop && { flexGrow: 1, justifyContent: "center", paddingVertical: spacing.xxxl }]} keyboardShouldPersistTaps="handled">
        {desktop ? null : (
        <View style={[styles.hero, { paddingTop: insets.top + spacing.xxxl }]}>
          <Image source={{ uri: images.neonSetup }} style={styles.heroImg} contentFit="cover" transition={500} />
          <LinearGradient colors={[colors.scrimClear, colors.surface]} style={styles.heroImg} />
          <Animated.Text entering={FadeInDown.duration(600)} style={styles.logo} testID="app-logo">
            RANDE<Text style={{ color: colors.brandPrimary }}>VU</Text>
          </Animated.Text>
          <TypewriterText text="Your squad, your clips, your scene. Find gamers, share plays, and stay locked in." style={styles.tagline} delay={500} />
        </View>
        )}

        <Animated.View entering={FadeInDown.delay(300).springify()} style={styles.form}>
          <View style={styles.switch}>
            {(["login", "register"] as const).map((m) => (
              <Pressable key={m} testID={`auth-mode-${m}`} onPress={() => setMode(m)} style={[styles.switchItem, mode === m && styles.switchActive]}>
                <Text style={[styles.switchText, mode === m && { color: colors.onBrandPrimary }]}>{m === "login" ? "Sign In" : "Join"}</Text>
              </Pressable>
            ))}
          </View>

          <Pressable testID="google-signin-button" onPress={google} disabled={gBusy} style={({ pressed }) => [styles.google, (pressed || gBusy) && { opacity: 0.7 }]} accessibilityLabel="Continue with Google">
            {gBusy ? <ActivityIndicator color="#1F1F1F" /> : <Ionicons name="logo-google" size={20} color="#1F1F1F" />}
            <Text style={styles.googleText}>Continue with Google</Text>
          </Pressable>
          <View style={styles.orRow}>
            <View style={styles.orLine} />
            <Text style={styles.orText}>OR USE EMAIL</Text>
            <View style={styles.orLine} />
          </View>

          {mode === "register" && (
            <Animated.View entering={FadeInDown}>
              <Text style={styles.label}>GAMERTAG</Text>
              <TextInput testID="register-username-input" value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="NeonViper" placeholderTextColor={colors.muted} style={styles.input} />
              <Text style={styles.label}>YOUR COLOR</Text>
              <ColorPicker testID="register-color" value={color} onChange={setColor} />
            </Animated.View>
          )}
          <Text style={styles.label}>EMAIL</Text>
          <TextInput testID="auth-email-input" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@email.com" placeholderTextColor={colors.muted} style={styles.input} />
          <Text style={styles.label}>PASSWORD</Text>
          <TextInput testID="auth-password-input" value={password} onChangeText={setPassword} secureTextEntry placeholder={mode === "register" ? "At least 8 characters" : "••••••••"} placeholderTextColor={colors.muted} style={styles.input} />
          {mode === "login" ? (
            <Pressable testID="forgot-password-link" onPress={() => router.push({ pathname: "/forgot-password", params: { email } })} style={styles.forgot} hitSlop={6}>
              <Text style={styles.forgotText}>Forgot password?</Text>
            </Pressable>
          ) : null}

          {mode === "register" && (
            <Animated.View entering={FadeInDown.delay(100)}>
              <Text style={styles.label}>PICK YOUR GAMES · POWERS YOUR FOR YOU FEED</Text>
              <View style={styles.games}>
                {GAMES.map((g) => (
                  <Chip key={g} testID={`register-game-${g}`} label={g} selected={games.includes(g)} onPress={() => setGames((s) => (s.includes(g) ? s.filter((x) => x !== g) : [...s, g]))} />
                ))}
              </View>
            </Animated.View>
          )}

          {error ? (
            <Text style={styles.error} testID="auth-error">
              {error}
            </Text>
          ) : null}
          <Button testID="auth-submit-button" label={mode === "login" ? "Enter the lobby" : "Create account"} loading={busy} onPress={submit} />
          <Pressable testID="auth-browse-link" accessibilityRole="link" style={styles.browse} onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))}>
            <Text style={styles.forgotText}>Not now, keep browsing</Text>
          </Pressable>
        </Animated.View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  hero: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, minHeight: 300, justifyContent: "flex-end" },
  heroImg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  logo: { fontFamily: fonts.display, fontSize: 52, color: c.onSurface, letterSpacing: 2 },
  tagline: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: c.onSurfaceSecondary, marginTop: spacing.sm },
  form: { paddingHorizontal: spacing.xl, gap: spacing.sm },
  google: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.md, height: 52, borderRadius: radius.md, backgroundColor: "#FFFFFF" },
  googleText: { fontFamily: fonts.bodySemi, fontSize: 16, color: "#1F1F1F" },
  orRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginVertical: spacing.sm },
  orLine: { flex: 1, height: 1, backgroundColor: c.divider },
  orText: { fontFamily: fonts.display, fontSize: 11, letterSpacing: 1.5, color: c.muted },
  switch: { flexDirection: "row", backgroundColor: c.surfaceSecondary, borderRadius: radius.md, padding: 4, borderWidth: 1, borderColor: c.border, marginBottom: spacing.sm },
  switchItem: { flex: 1, height: 40, alignItems: "center", justifyContent: "center", borderRadius: radius.sm },
  switchActive: { backgroundColor: c.brandPrimary },
  switchText: { fontFamily: fonts.display, fontSize: 16, letterSpacing: 1, color: c.muted, textTransform: "uppercase" },
  label: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1.5, color: c.muted, marginTop: spacing.sm, marginBottom: spacing.xs },
  input: {
    height: 50,
    borderRadius: radius.md,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: spacing.lg,
    color: c.onSurface,
    fontFamily: fonts.body,
    fontSize: 15,
  },
  games: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  error: { color: c.error, fontFamily: fonts.bodyMedium, fontSize: 14, marginVertical: spacing.sm },
  forgot: { alignSelf: "flex-end", minHeight: 44, justifyContent: "center" },
  browse: { alignSelf: "center", minHeight: 44, justifyContent: "center" },
  browse: { alignSelf: "center", minHeight: 44, justifyContent: "center", marginTop: spacing.sm },
  browseText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: c.muted, textDecorationLine: "underline" },
  deskRoot: { flexDirection: "row" },
  deskHero: { flex: 1, justifyContent: "flex-end", padding: spacing.xxxl, paddingBottom: 96 },
  deskForm: { width: 480, flexGrow: 0, borderLeftWidth: 1, borderLeftColor: c.divider },
  forgotText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: c.brandPrimary },
}));
