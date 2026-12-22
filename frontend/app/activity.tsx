import React, { useEffect } from "react";
import { ActivityIndicator, FlatList, RefreshControl, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@/src/components/Icon";

import { Activity, api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { ago } from "@/src/components/PostCard";
import { PressableScale } from "@/src/components/PressableScale";
import { Avatar, EmptyState, StackHeader } from "@/src/components/ui";

const META: Record<Activity["type"], { icon: string; verb: string }> = {
  like: { icon: "heart", verb: "liked your post" },
  comment: { icon: "chatbubble", verb: "replied to" },
  follow: { icon: "person-add", verb: "started following you" },
  join: { icon: "people", verb: "joined your squad" },
  message: { icon: "chatbubbles", verb: "messaged in" },
  badge: { icon: "ribbon", verb: "awarded you a badge" },
  moderation: { icon: "warning", verb: "· content blocked" },
  creator: { icon: "color-palette", verb: "· creator update" },
};

export default function ActivityScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["activity"], queryFn: () => api<Activity[]>("/activity") });

  useEffect(() => {
    if (q.data && q.data.some((a) => !a.read)) {
      api("/activity/read", { method: "POST" }).then(() => qc.invalidateQueries({ queryKey: ["unread"] }));
    }
  }, [q.data, qc]);

  const open = (a: Activity) => {
    if (a.type === "follow" || (a.type === "moderation" && a.actor.id !== user?.id)) router.push(`/user/${a.actor.id}`);
    else if (a.type === "badge" && user) router.push(`/user/${user.id}`);
    else if (a.type === "message" && a.post_id) router.push(`/squad/${a.post_id}`);
    else if (a.post_id) router.push(`/post/${a.post_id}`);
  };

  return (
    <View style={styles.root}>
      <StackHeader title="Activity" />
      <FlatList
        testID="activity-list"
        data={q.data ?? []}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => q.refetch()} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
        ListEmptyComponent={
          q.isLoading ? (
            <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xxl }} />
          ) : (
            <EmptyState testID="activity-empty" icon="notifications" title="All quiet" text="Likes, replies, follows and squad joins will show up here." />
          )
        }
        renderItem={({ item, index }) => {
          const m = META[item.type];
          return (
            <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 40).springify().damping(18)}>
              <PressableScale testID={`activity-item-${item.id}`} scaleTo={0.98} onPress={() => open(item)} style={[styles.row, !item.read && styles.unread]}>
                <View>
                  <Avatar name={item.actor.username} color={item.actor.avatar_color} photo={item.actor.avatar_path} size={42} />
                  <View style={styles.badge}>
                    <Ionicons name={m.icon as any} size={11} color={colors.onBrandPrimary} />
                  </View>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.text} numberOfLines={2}>
                    <Text style={styles.actor}>@{item.actor.username}</Text> {m.verb}
                    {item.post_title && item.type !== "like" && item.type !== "follow" && item.type !== "join" ? <Text style={styles.post}> {item.post_title}</Text> : null}
                  </Text>
                  {item.type === "badge" || item.type === "moderation" || item.type === "creator" ? (
                    <Text style={[styles.snippet, { color: item.type === "moderation" ? colors.error : colors.brandPrimary }]} numberOfLines={2} testID={`activity-text-${item.id}`}>
                      {item.type === "moderation" && item.actor.id !== user?.id ? `@${item.actor.username} ${item.text}` : item.text}
                    </Text>
                  ) : item.text ? (
                    <Text style={styles.snippet} numberOfLines={1}>
                      “{item.text}”
                    </Text>
                  ) : item.post_title && (item.type === "like" || item.type === "join") ? (
                    <Text style={styles.snippet} numberOfLines={1}>
                      {item.post_title}
                    </Text>
                  ) : null}
                </View>
                <Text style={styles.time}>{ago(item.created_at)}</Text>
              </PressableScale>
            </Animated.View>
          );
        }}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  unread: { backgroundColor: c.brandSecondary },
  badge: { position: "absolute", right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.surface },
  text: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.onSurfaceSecondary },
  actor: { fontFamily: fonts.bodySemi, color: c.onSurface },
  post: { fontFamily: fonts.bodySemi, color: c.brandPrimary },
  snippet: { fontFamily: fonts.body, fontSize: 13, color: c.muted, marginTop: 2 },
  time: { fontFamily: fonts.displaySemi, fontSize: 13, color: c.muted, borderRadius: radius.sm },
}));
