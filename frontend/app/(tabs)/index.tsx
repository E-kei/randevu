import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import Animated, { ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@/src/components/Icon";

import { api, User } from "@/src/api";
import { useAuth } from "@/src/auth";
import { NewsTopicChips } from "@/src/components/NewsTopicChips";
import { GAMES } from "@/src/games";
import { usesNativeTabs } from "@/src/navigation";
import { useLayout } from "@/src/responsive";
import { Logo } from "@/src/components/WebShell";
import { openMenu } from "@/src/components/MobileDrawer";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { sz } from "@/src/scale";
import { FeedList } from "@/src/components/FeedList";
import { PressableScale } from "@/src/components/PressableScale";
import { Avatar, Button, Chip, Fab, Segmented } from "@/src/components/ui";

export default function Home() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const router = useRouter();
  const { user, setUser } = useAuth();
  const saveTopics = async (news_topics: string[]) => {
    if (!user) return;
    setUser({ ...user, news_topics });
    try {
      setUser(await api<User>("/users/me", { method: "PUT", body: { news_topics } }));
    } catch {
      setUser(user);
    }
  };
  const { desktop } = useLayout();
  const [sort, setSort] = useState("new");
  const unread = useQuery({ queryKey: ["unread"], queryFn: () => api<{ count: number }>("/activity/unread"), refetchInterval: 15000, enabled: !!user });
  const dmUnread = useQuery({ queryKey: ["dm-unread"], queryFn: () => api<{ count: number }>("/dms/unread"), refetchInterval: 15000, enabled: !!user });
  const menuCount = (unread.data?.count ?? 0) + (dmUnread.data?.count ?? 0);
  const hubGames = user?.games.length ? [...user.games, ...GAMES.filter((g) => !user.games.includes(g))] : GAMES;

  const quickLinks = (
    <View style={styles.quick}>
      <View style={styles.quickRow}>
        <PressableScale testID="home-help-hub-link" onPress={() => router.push("/help")} style={styles.quickCard}>
          <Ionicons name="help-buoy" size={22} color={colors.brandPrimary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.quickTitle}>Help Hub</Text>
            <Text style={styles.quickSub}>Guides & unstuck tips</Text>
          </View>
        </PressableScale>
        <PressableScale testID="home-my-squads-link" onPress={() => router.push("/squads")} style={styles.quickCard}>
          <Ionicons name="chatbubbles" size={22} color={colors.brandPrimary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.quickTitle}>My Squads</Text>
            <Text style={styles.quickSub}>Squad chats</Text>
          </View>
        </PressableScale>
      </View>
      <Text style={styles.quickLabel}>GAME HUBS</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, height: sz(56) }} contentContainerStyle={{ gap: spacing.sm, alignItems: "center", paddingHorizontal: spacing.lg }} testID="home-game-hubs">
        {hubGames.map((g) => (
          <Chip key={g} testID={`home-hub-${g}`} icon="game-controller" label={g} onPress={() => router.push({ pathname: "/game/[name]", params: { name: g } })} />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <View style={styles.topRow}>
          {desktop ? (
            <Text style={styles.deskTitle} testID="home-logo">Home</Text>
          ) : (
            <Pressable testID="home-menu-button" accessibilityRole="button" accessibilityLabel="Open menu" onPress={openMenu} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View>
                <Ionicons name="menu" size={24} color={colors.onSurface} />
                {menuCount > 0 ? (
                  <View style={styles.menuBadge} testID="home-menu-badge">
                    <Text style={styles.menuBadgeText}>{menuCount > 9 ? "9+" : menuCount}</Text>
                  </View>
                ) : null}
              </View>
              <Logo size={28} />
            </Pressable>
          )}
          <View style={styles.topActions}>
            <PressableScale testID="home-search-button" accessibilityLabel="Search" onPress={() => router.push("/search")} style={styles.bell}>
              <Ionicons name="search" size={21} color={colors.onSurface} />
            </PressableScale>
            <PressableScale testID="home-lfg-button" onPress={() => router.push("/lfg")} style={styles.lfgBtn}>
              <Ionicons name="people" size={16} color={colors.onBrandSecondary} />
              <Text style={styles.lfgText}>LFG</Text>
            </PressableScale>
            {user ? (
            <PressableScale testID="home-messages-button" accessibilityLabel="Messages" onPress={() => router.push("/messages")} style={styles.bell}>
              <Ionicons name="mail-outline" size={22} color={colors.onSurface} />
              {dmUnread.data?.count ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText} testID="home-dm-unread-count">{dmUnread.data.count > 9 ? "9+" : dmUnread.data.count}</Text>
                </View>
              ) : null}
            </PressableScale>
            ) : null}
            {user ? (
            <PressableScale testID="home-activity-button" onPress={() => router.push("/activity")} style={styles.bell}>
              <Ionicons name="notifications-outline" size={22} color={colors.onSurface} />
              {unread.data?.count ? (
                <Animated.View entering={ZoomIn.springify()} style={styles.badge}>
                  <Text style={styles.badgeText} testID="home-unread-count">
                    {unread.data.count > 9 ? "9+" : unread.data.count}
                  </Text>
                </Animated.View>
              ) : null}
            </PressableScale>
            ) : null}
            {user ? (
              <PressableScale testID="home-profile-button" onPress={() => router.push(`/user/${user.id}`)}>
                <Avatar name={user.username} color={user.avatar_color} photo={user.avatar_path} size={38} />
              </PressableScale>
            ) : (
              <PressableScale testID="home-signin-button" onPress={() => router.push("/login")} style={styles.signIn}>
                <Text style={styles.signInText}>SIGN IN</Text>
              </PressableScale>
            )}
          </View>
        </View>
        <Segmented
          testID="feed-toggle"
          value={sort}
          onChange={setSort}
          options={[
            { key: "new", label: "Newest" },
            { key: "foryou", label: "For You" },
          ]}
        />
        {user ? <NewsTopicChips testID="home-news-topics" value={user.news_topics ?? []} onChange={saveTopics} /> : null}
      </View>
      <FeedList
        ads
        trending
        key={sort}
        testID="home-feed"
        params={{ sort }}
        header={quickLinks}
        bottomPad={bottomChrome + 96}
        empty={
          sort === "foryou"
            ? {
                icon: "sparkles",
                title: "Tune your feed",
                text: "Follow players and pick your games. Posts that match land here first.",
                action: <Button testID="empty-pick-games-button" label="Pick games" variant="secondary" small onPress={() => router.push("/edit-profile")} />,
              }
            : { icon: "game-controller", title: "No new posts", text: "Be the first to drop something in the lobby." }
        }
      />
      {desktop ? null : <Fab testID="home-compose-fab" icon="add" label="Post" bottom={bottomChrome + spacing.lg} onPress={() => router.push(user ? "/compose" : "/login")} />}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  menuBadge: { position: "absolute", top: -6, right: -8, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.surface },
  menuBadgeText: { fontFamily: fonts.display, fontSize: 11, color: c.onBrandPrimary, lineHeight: 13 },
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.md, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  deskTitle: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface, letterSpacing: 0.5 },
  signIn: { height: 38, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  signInText: { fontFamily: fonts.display, fontSize: 15, letterSpacing: 1, color: c.onBrandPrimary },
  topActions: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  lfgBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: c.brandSecondary,
    borderWidth: 1,
    borderColor: c.brandPrimary,
  },
  lfgText: { fontFamily: fonts.display, fontSize: 15, letterSpacing: 1, color: c.onBrandSecondary },
  bell: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceTertiary },
  badge: { position: "absolute", top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  badgeText: { fontFamily: fonts.display, fontSize: 11, color: c.onBrandPrimary },
  quick: { paddingTop: spacing.md },
  quickRow: { flexDirection: "row", gap: spacing.md, paddingHorizontal: spacing.lg },
  quickCard: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border },
  quickTitle: { fontFamily: fonts.display, fontSize: 16, color: c.onSurface },
  quickSub: { fontFamily: fonts.body, fontSize: 11, color: c.muted },
  quickLabel: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 2, color: c.brandPrimary, paddingHorizontal: spacing.lg, marginTop: spacing.lg },
}));
