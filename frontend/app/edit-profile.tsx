import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";

import { api, User } from "@/src/api";
import { useAuth } from "@/src/auth";
import { GAMES, PLATFORMS } from "@/src/games";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Button, Chip, StackHeader } from "@/src/components/ui";

export default function EditProfile() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { user, setUser } = useAuth();
  const [bio, setBio] = useState(user?.bio ?? "");
  const [games, setGames] = useState<string[]>(user?.games ?? []);
  const [platforms, setPlatforms] = useState<string[]>(user?.platforms ?? []);
  const [busy, setBusy] = useState(false);
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const save = async () => {
    setBusy(true);
    try {
      const u = await api<User>("/users/me", { method: "PUT", body: { bio, games, platforms } });
      setUser(u);
      qc.invalidateQueries({ queryKey: ["user"] });
      qc.invalidateQueries({ queryKey: ["posts"] });
      toast("Profile updated", { type: "success" });
      router.back();
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <StackHeader title="Edit profile" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl, gap: spacing.sm }}>
        <Text style={styles.label}>BIO</Text>
        <TextInput testID="edit-bio-input" value={bio} onChangeText={setBio} maxLength={200} multiline placeholder="Main, rank, vibe…" placeholderTextColor={colors.muted} style={styles.input} />
        <Text style={styles.label}>YOUR GAMES · SHAPES YOUR FOR YOU FEED</Text>
        <View style={styles.wrap}>
          {GAMES.map((g) => (
            <Chip key={g} testID={`edit-game-${g}`} label={g} selected={games.includes(g)} onPress={() => toggle(games, setGames, g)} />
          ))}
        </View>
        <Text style={styles.label}>PLATFORMS</Text>
        <View style={styles.wrap}>
          {PLATFORMS.map((p) => (
            <Chip key={p} testID={`edit-platform-${p}`} label={p} selected={platforms.includes(p)} onPress={() => toggle(platforms, setPlatforms, p)} />
          ))}
        </View>
        <View style={{ marginTop: spacing.xl }}>
          <Button testID="edit-save-button" label="Save" loading={busy} onPress={save} />
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  label: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1.5, color: c.muted, marginTop: spacing.md },
  input: { minHeight: 90, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, padding: spacing.lg, color: c.onSurface, fontFamily: fonts.body, fontSize: 15, textAlignVertical: "top" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
}));
