import React from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";

import { api, Author } from "@/src/api";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Avatar, Button, EmptyState, StackHeader } from "@/src/components/ui";

type Application = { user: Author; email: string; note: string; applied_at: string; status: string };

export default function AdminCreators() {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const q = useQuery({ queryKey: ["admin-creators"], queryFn: () => api<Application[]>("/admin/creators?status=pending") });
  const decide = async (uid: string, approve: boolean) => {
    try { await api(`/admin/creators/${uid}/decision`, { method: "POST", body: { approve } }); toast(approve ? "Creator approved" : "Application declined", { type: "success" }); q.refetch(); }
    catch (e: any) { toast(e.message, { type: "error" }); }
  };
  return (
    <View style={styles.root}>
      <StackHeader title="Creator applications" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
        {q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
        {q.isError ? <Text style={styles.note}>{(q.error as Error).message}</Text> : null}
        {q.data && !q.data.length ? <EmptyState icon="color-palette-outline" title="No pending applications" text="New creator applications will show up here." testID="admin-creators-empty" /> : null}
        {(q.data ?? []).map((a) => (
          <View key={a.user.id} style={styles.card} testID={`admin-creator-${a.user.id}`}>
            <View style={styles.row}>
              <Avatar name={a.user.username} color={a.user.avatar_color} photo={a.user.avatar_path} size={40} />
              <View style={{ flex: 1 }}><Text style={styles.name}>@{a.user.username}</Text><Text style={styles.note}>{a.email}</Text></View>
            </View>
            {a.note ? <Text style={styles.note}>{a.note}</Text> : null}
            <View style={styles.row}>
              <Button testID={`admin-approve-${a.user.id}`} small label="Approve" onPress={() => decide(a.user.id, true)} />
              <Button testID={`admin-decline-${a.user.id}`} small variant="ghost" label="Decline" onPress={() => decide(a.user.id, false)} />
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  card: { gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  name: { fontFamily: fonts.display, fontSize: 18, color: c.onSurface },
  note: { fontFamily: fonts.body, fontSize: 14, color: c.onSurfaceSecondary },
}));
