import React from "react";
import { ActivityIndicator, FlatList, RefreshControl, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { api, Post } from "@/src/api";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { ago } from "@/src/components/PostCard";
import { PressableScale } from "@/src/components/PressableScale";
import { Button, EmptyState, StackHeader, Tag } from "@/src/components/ui";

export default function MySquads() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const q = useQuery({ queryKey: ["squads"], queryFn: () => api<Post[]>("/squads/mine"), refetchInterval: 15000 });

  return (
    <View style={styles.root}>
      <StackHeader title="My squads" />
      <FlatList
        testID="squads-list"
        data={q.data ?? []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => q.refetch()} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
        ListEmptyComponent={
          q.isLoading ? (
            <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xxl }} />
          ) : (
            <EmptyState
              testID="squads-empty"
              icon="people"
              title="No squads yet"
              text="Join or post a squad in Looking For Gamer and its chat will live here."
              action={<Button testID="squads-find-button" label="Find a squad" variant="secondary" small onPress={() => router.push("/lfg")} />}
            />
          )
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 60).springify().damping(18)}>
            <PressableScale testID={`squad-row-${item.id}`} scaleTo={0.98} onPress={() => router.push(`/squad/${item.id}`)} style={styles.card}>
              <View style={styles.icon}>
                <Ionicons name="people" size={22} color={colors.brandPrimary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.game}>{item.game.toUpperCase()}</Text>
                <Text style={styles.title} numberOfLines={1}>
                  {item.title || "Squad"}
                </Text>
                <Text style={styles.last} numberOfLines={1}>
                  {item.last_message ? item.last_message.body : "No messages yet. Say hi!"}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: spacing.xs }}>
                <Tag label={`${item.lfg?.joined_count}/${item.lfg?.slots}`} icon="person" />
                <Text style={styles.time}>{ago(item.last_message?.created_at ?? item.created_at)}</Text>
              </View>
            </PressableScale>
          </Animated.View>
        )}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  card: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border },
  icon: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: c.brandSecondary, alignItems: "center", justifyContent: "center" },
  game: { fontFamily: fonts.display, fontSize: 11, letterSpacing: 1.5, color: c.brandPrimary },
  title: { fontFamily: fonts.display, fontSize: 18, color: c.onSurface },
  last: { fontFamily: fonts.body, fontSize: 13, color: c.muted },
  time: { fontFamily: fonts.displaySemi, fontSize: 12, color: c.muted },
}));
