import React from "react";
import { ActivityIndicator, FlatList, RefreshControl, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { ago } from "@/src/components/PostCard";
import { Button, EmptyState, StackHeader, Tag } from "@/src/components/ui";

type Report = { id: string; target_type: string; target_id: string; reason: string; details: string; created_at: string; preview: string };

export default function Reports() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const q = useQuery({ queryKey: ["admin-reports"], queryFn: () => api<Report[]>("/admin/reports") });

  const resolve = async (r: Report, action: "dismiss" | "remove") => {
    try {
      await api(`/admin/reports/${r.id}/resolve?action=${action}`, { method: "POST" });
      toast(action === "remove" ? "Content removed" : "Report dismissed", { type: "success" });
      q.refetch();
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
  };

  return (
    <View style={styles.root}>
      <StackHeader title="Moderation" />
      <FlatList
        testID="reports-list"
        data={q.data ?? []}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => q.refetch()} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
        ListEmptyComponent={
          q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : q.isError ? <Text style={styles.sub}>{(q.error as Error).message}</Text> : <EmptyState testID="reports-empty" icon="shield-checkmark" title="Queue is clear" text="No open reports right now." />
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 50)} style={styles.card} testID={`report-${item.id}`}>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <Tag label={item.target_type.toUpperCase()} icon="flag" />
              <Tag label={item.reason.toUpperCase()} />
              <Text style={[styles.sub, { marginLeft: "auto" }]}>{ago(item.created_at)}</Text>
            </View>
            <Text style={styles.preview}>{item.preview}</Text>
            {item.details ? <Text style={styles.sub}>“{item.details}”</Text> : null}
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Button testID={`report-dismiss-${item.id}`} small variant="ghost" label="Dismiss" onPress={() => resolve(item, "dismiss")} />
              </View>
              {item.target_type !== "user" ? (
                <View style={{ flex: 1 }}>
                  <Button testID={`report-remove-${item.id}`} small label="Remove" onPress={() => resolve(item, "remove")} />
                </View>
              ) : null}
            </View>
          </Animated.View>
        )}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.lg, gap: spacing.md },
  preview: { fontFamily: fonts.bodyMedium, fontSize: 15, color: c.onSurface },
  sub: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
}));
