import React from "react";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, DmThread } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, makeStyles, spacing, useTheme } from "@/src/theme";
import { ago } from "@/src/components/PostCard";
import { Avatar, EmptyState, StackHeader } from "@/src/components/ui";
import { BadgeIcon } from "@/src/components/Badge";

export default function Messages() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["dms"], queryFn: () => api<DmThread[]>("/dms"), refetchInterval: 10000 });

  return (
    <View style={styles.root}>
      <StackHeader title="Messages" />
      {q.isLoading ? (
        <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xxl }} />
      ) : (
        <FlatList
          testID="dm-thread-list"
          data={q.data ?? []}
          keyExtractor={(t) => t.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl, flexGrow: 1 }}
          ListEmptyComponent={
            <EmptyState icon="mail-outline" title="No messages yet" testID="dm-empty" text="Open a player's profile and tap Message to start a conversation." />
          }
          renderItem={({ item }) => (
            <Pressable testID={`dm-thread-${item.id}`} onPress={() => router.push(`/dm/${item.id}`)} style={({ hovered }: any) => [styles.row, hovered && styles.hover]}>
              <Avatar name={item.other.username} color={item.other.avatar_color} photo={item.other.avatar_path} size={48} />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.top}>
                  <Text style={[styles.name, item.unread && { color: colors.brandPrimary }]} numberOfLines={1}>
                    {item.other.username} <BadgeIcon id={item.other.badge} size={13} />
                  </Text>
                  <Text style={styles.time}>{ago(item.updated_at)}</Text>
                </View>
                <Text style={[styles.preview, item.unread && styles.unreadText]} numberOfLines={1}>
                  {item.last_message.author_id === user?.id ? "You: " : ""}
                  {item.last_message.body}
                </Text>
              </View>
              {item.unread ? <View style={styles.dot} testID={`dm-unread-${item.id}`} /> : null}
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  hover: { backgroundColor: c.surfaceSecondary },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  name: { flexShrink: 1, fontFamily: fonts.display, fontSize: 17, color: c.onSurface },
  time: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
  preview: { fontFamily: fonts.body, fontSize: 14, color: c.muted },
  unreadText: { color: c.onSurface, fontFamily: fonts.bodyMedium },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.brandPrimary },
}));
