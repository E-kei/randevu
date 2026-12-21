import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";

import { api, User } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Button } from "@/src/components/ui";

const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

// Gamertag can be changed once every 2 weeks (enforced by the server).
export function UsernameEditor() {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.username ?? "");
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const locked = !!user.next_username_change_at && new Date(user.next_username_change_at) > new Date();
  const save = async () => {
    setBusy(true);
    try {
      const u = await api<User>("/users/me/username", { method: "PUT", body: { username: name.trim() } });
      setUser(u);
      setName(u.username);
      qc.invalidateQueries({ queryKey: ["user"] });
      qc.invalidateQueries({ queryKey: ["posts"] });
      toast("Gamertag updated", { type: "success" });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.row}>
        <TextInput
          testID="edit-username-input"
          value={name}
          onChangeText={setName}
          editable={!locked}
          autoCapitalize="none"
          maxLength={20}
          placeholderTextColor={colors.muted}
          style={[styles.input, locked && { opacity: 0.6 }]}
        />
        <View style={{ width: 120 }}>
          <Button testID="edit-username-save" small label="Change" loading={busy} disabled={locked || name.trim() === user.username || name.trim().length < 3} onPress={save} />
        </View>
      </View>
      <Text style={styles.hint} testID="edit-username-hint">
        {locked ? `You can change your gamertag again on ${fmt(user.next_username_change_at!)}.` : "You can change your gamertag once every 2 weeks."}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  input: { flex: 1, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.lg, paddingVertical: 12, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
  hint: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
}));
