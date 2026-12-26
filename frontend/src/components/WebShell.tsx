import React, { useState } from "react";
import { Linking, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { Ionicons } from "@/src/components/Icon";

import { api, NewsItem, Post } from "@/src/api";
import { useAuth } from "@/src/auth";
import { BARE_PATHS, useLayout } from "@/src/responsive";
import { useScale } from "@/src/scale";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { Avatar, Button } from "@/src/components/ui";
import { BadgeIcon } from "@/src/components/Badge";
import { MobileDrawer } from "@/src/components/MobileDrawer";

export function Logo({ size: base = 28 }: { size?: number }) {
  const { colors } = useTheme();
  const size = base * useScale();
  return (
    <Text style={{ fontFamily: fonts.display, fontSize: size, color: colors.onSurface, letterSpacing: 1.5 }} testID="brand-logo">
      RANDE<Text style={{ color: colors.brandPrimary }}>VU</Text>
    </Text>
  );
}

type NavItem = { key: string; label: string; icon: string; href: string; match: (p: string) => boolean; authOnly?: boolean; badge?: number };

function Sidebar({ onNavigate, drawer = false }: { onNavigate?: () => void; drawer?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const pathname = usePathname();
  const { user, logout: signOut } = useAuth();
  const nav = useRouter();
  const router = { push: (href: any) => (onNavigate?.(), nav.push(href)) };
  const logout = () => (onNavigate?.(), signOut());
  const unread = useQuery({ queryKey: ["unread"], queryFn: () => api<{ count: number }>("/activity/unread"), refetchInterval: 15000, enabled: !!user });
  const dmUnread = useQuery({ queryKey: ["dm-unread"], queryFn: () => api<{ count: number }>("/dms/unread"), refetchInterval: 15000, enabled: !!user });

  const items: NavItem[] = [
    { key: "home", label: "Home", icon: "home", href: "/", match: (p) => p === "/" },
    { key: "search", label: "Search", icon: "search", href: "/search", match: (p) => p === "/search" },
    { key: "forum", label: "Forum", icon: "chatbubbles", href: "/forum", match: (p) => p === "/forum" },
    { key: "clips", label: "Clips", icon: "play-circle", href: "/clips", match: (p) => p === "/clips" },
    { key: "arena", label: "Arena", icon: "trophy", href: "/arena", match: (p) => p === "/arena" },
    { key: "lfg", label: "Find a Squad", icon: "people", href: "/lfg", match: (p) => p === "/lfg" },
    { key: "help", label: "Help Hub", icon: "help-buoy", href: "/help", match: (p) => p === "/help" },
    { key: "emotes", label: "Emotes", icon: "happy", href: "/emotes", match: (p) => p.startsWith("/emotes") || p.startsWith("/storefront/") },
    ...(user && (user.creator_status === "approved" || user.role === "admin") ? [{ key: "creator", label: "Creator Studio", icon: "color-palette", href: "/creator", match: (p: string) => p === "/creator" || p.startsWith("/creator/") }] : []),
    ...(user?.badges?.includes("creator") ? [{ key: "creator-hub", label: "Creator Hub", icon: "storefront", href: "/creator-hub", match: (p: string) => p.startsWith("/creator-hub") }] : []),
    ...(user?.role === "admin" ? [{ key: "admin-badges", label: "Manage Badges", icon: "ribbon", href: "/admin-badges", match: (p: string) => p === "/admin-badges" }] : []),
    ...(user?.role === "admin" ? [{ key: "creator-apps", label: "Creator Apps", icon: "shield-checkmark", href: "/admin-creators", match: (p: string) => p === "/admin-creators" }] : []),
    { key: "store", label: "Badge Store", icon: "diamond", href: "/store", match: (p) => p === "/store" },
    { key: "purchases", label: "My Purchases", icon: "bag-handle", href: "/purchases", match: (p) => p === "/purchases", authOnly: true },
    { key: "activity", label: "Activity", icon: "notifications", href: "/activity", match: (p) => p === "/activity", authOnly: true, badge: unread.data?.count },
    { key: "messages", label: "Messages", icon: "mail", href: "/messages", match: (p) => p === "/messages" || p.startsWith("/dm/"), authOnly: true, badge: dmUnread.data?.count },
    { key: "squads", label: "My Squads", icon: "chatbox-ellipses", href: "/squads", match: (p) => p === "/squads" || p.startsWith("/squad/"), authOnly: true },
    ...(user ? [{ key: "profile", label: "Profile", icon: "person", href: `/user/${user.id}`, match: (p: string) => p === `/user/${user.id}` }] : []),
    { key: "settings", label: "Settings", icon: "settings", href: "/settings", match: (p) => p === "/settings", authOnly: true },
  ];

  return (
    <View style={[styles.sidebar, drawer && styles.drawerSidebar]} testID={drawer ? "mobile-menu" : "web-sidebar"}>
      <Pressable onPress={() => router.push("/")} style={styles.logoWrap} testID="sidebar-logo">
        <Logo size={32} />
      </Pressable>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 2 }} showsVerticalScrollIndicator={false}>
        {items
          .filter((i) => !i.authOnly || user)
          .map((i) => {
            const active = i.match(pathname);
            return (
              <Pressable
                key={i.key}
                testID={`${drawer ? "menu" : "sidebar"}-${i.key}`}
                onPress={() => router.push(i.href as any)}
                style={({ hovered }: any) => [styles.navItem, active && styles.navActive, hovered && !active && styles.navHover]}
              >
                <Ionicons name={(active ? i.icon : `${i.icon}-outline`) as any} size={22} color={active ? colors.brandPrimary : colors.onSurfaceSecondary} />
                <Text style={[styles.navText, active && { color: colors.brandPrimary }]}>{i.label}</Text>
                {i.badge ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{i.badge > 9 ? "9+" : i.badge}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        <View style={{ marginTop: spacing.lg }}>
          <Button testID="sidebar-post-button" label={user ? "Create post" : "Join Randevu"} onPress={() => router.push(user ? "/compose" : "/login")} />
        </View>
      </ScrollView>
      {user ? (
        <View style={styles.me}>
          <Pressable style={styles.meRow} onPress={() => router.push(`/user/${user.id}`)} testID="sidebar-me">
            <Avatar name={user.username} color={user.avatar_color} photo={user.avatar_path} size={40} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={[styles.meName, { flexShrink: 1 }]} numberOfLines={1}>{user.username}</Text>
                <BadgeIcon id={user.featured_badge} size={16} testID="sidebar-me-badge" />
              </View>
              <Text style={styles.meSub} numberOfLines={1}>{user.games.slice(0, 2).join(" · ") || "Gamer"}</Text>
            </View>
          </Pressable>
          <Pressable onPress={logout} hitSlop={8} testID="sidebar-logout" style={styles.iconBtn}>
            <Ionicons name="log-out-outline" size={20} color={colors.muted} />
          </Pressable>
        </View>
      ) : (
        <View style={styles.me}>
          <Pressable onPress={() => router.push("/login")} testID="sidebar-signin" style={styles.signIn}>
            <Ionicons name="log-in-outline" size={20} color={colors.brandPrimary} />
            <Text style={styles.signInText}>Sign in</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function RightRail() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const news = useQuery({ queryKey: ["external-news", "news"], queryFn: () => api<NewsItem[]>("/external-news?topic=news"), staleTime: 5 * 60000 });
  const squads = useQuery({ queryKey: ["posts", { category: "lfg", rail: "1" }], queryFn: () => api<Post[]>("/posts?category=lfg&limit=4") });
  const [query, setQuery] = useState("");
  const go = () => router.push({ pathname: "/search", params: query.trim() ? { q: query.trim() } : {} });

  return (
    <ScrollView style={styles.rail} contentContainerStyle={{ gap: spacing.lg, padding: spacing.lg }} showsVerticalScrollIndicator={false} testID="web-right-rail" keyboardShouldPersistTaps="handled">
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          testID="rail-search-input"
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={go}
          returnKeyType="search"
          placeholder="Search Randevu"
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
        />
        <Pressable testID="rail-search-button" onPress={go} style={styles.searchBtn} accessibilityLabel="Search">
          <Ionicons name="arrow-forward" size={18} color={colors.onBrandPrimary} />
        </Pressable>
      </View>
      {!user ? (
        <View style={[styles.card, styles.ctaCard]}>
          <Text style={styles.cardKicker}>NEW HERE?</Text>
          <Text style={styles.ctaTitle}>Find your squad. Share your plays.</Text>
          <Text style={styles.ctaText}>Join free to post, like, reply and team up with gamers.</Text>
          <Button testID="rail-join-button" label="Create account" onPress={() => router.push("/login")} />
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardKicker}>OPEN SQUADS</Text>
        {(squads.data ?? []).map((p) => (
          <Pressable key={p.id} testID={`rail-squad-${p.id}`} onPress={() => router.push(`/post/${p.id}`)} style={({ hovered }: any) => [styles.row, hovered && styles.rowHover]}>
            <View style={styles.rowIcon}>
              <Ionicons name="game-controller" size={16} color={colors.brandPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle} numberOfLines={1}>{p.title || p.game}</Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {p.game} · {p.lfg ? `${p.lfg.joined_count}/${p.lfg.slots} joined` : "Squad"}
              </Text>
            </View>
          </Pressable>
        ))}
        {squads.data && squads.data.length === 0 ? <Text style={styles.rowSub}>No open squads right now.</Text> : null}
        <Pressable onPress={() => router.push("/lfg")} testID="rail-all-squads" style={styles.more}>
          <Text style={styles.moreText}>See all squads</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardKicker}>TRENDING NEWS</Text>
        {(news.data ?? []).slice(0, 5).map((n) => (
          <Pressable key={n.id} testID={`rail-news-${n.id}`} onPress={() => Linking.openURL(n.link)} style={({ hovered }: any) => [styles.row, hovered && styles.rowHover]}>
            {n.image ? <Image source={{ uri: n.image }} style={styles.thumb} contentFit="cover" /> : null}
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle} numberOfLines={2}>{n.title}</Text>
              <Text style={styles.rowSub}>{n.source}</Text>
            </View>
          </Pressable>
        ))}
        {news.isLoading ? <Text style={styles.rowSub}>Loading headlines…</Text> : null}
        <Pressable onPress={() => router.push("/arena")} testID="rail-all-news" style={styles.more}>
          <Text style={styles.moreText}>More in Arena</Text>
        </Pressable>
      </View>
      <Text style={styles.footer}>© {new Date().getFullYear()} Randevu</Text>
    </ScrollView>
  );
}

// Desktop website frame: sidebar | content column | right rail. Phones and narrow browsers render children as-is.
export function WebShell({ children }: { children: React.ReactNode }) {
  const styles = useStyles();
  const { desktop, wide } = useLayout();
  const pathname = usePathname();
  if (BARE_PATHS.includes(pathname)) return <>{children}</>;
  if (!desktop) {
    return (
      <View style={{ flex: 1 }}>
        {children}
        <MobileDrawer>{(close) => <Sidebar drawer onNavigate={close} />}</MobileDrawer>
      </View>
    );
  }
  return (
    <View style={styles.shell}>
      <View style={styles.inner}>
        <Sidebar />
        <View style={styles.center} testID="web-center-column">
          {children}
        </View>
        {wide ? <RightRail /> : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  shell: { flex: 1, backgroundColor: c.surface, alignItems: "center" },
  inner: { flex: 1, width: "100%", maxWidth: 1320, flexDirection: "row" },
  sidebar: { width: 260, paddingHorizontal: spacing.lg, paddingVertical: spacing.xl, borderRightWidth: 1, borderRightColor: c.divider, gap: spacing.lg },
  drawerSidebar: { width: "100%", flex: 1, borderRightWidth: 0, paddingTop: spacing.xl },
  logoWrap: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm, alignSelf: "flex-start" },
  navItem: { flexDirection: "row", alignItems: "center", gap: spacing.md, height: 48, paddingHorizontal: spacing.md, borderRadius: radius.lg },
  navHover: { backgroundColor: c.surfaceSecondary },
  navActive: { backgroundColor: c.brandSecondary },
  navText: { flex: 1, fontFamily: fonts.displaySemi, fontSize: 18, letterSpacing: 0.5, color: c.onSurfaceSecondary },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
  badgeText: { fontFamily: fonts.display, fontSize: 12, color: c.onBrandPrimary },
  me: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: c.divider },
  meRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 48 },
  meName: { fontFamily: fonts.bodySemi, fontSize: 15, color: c.onSurface },
  meSub: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  signIn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, height: 48, borderRadius: radius.lg, borderWidth: 1, borderColor: c.brandPrimary },
  signInText: { fontFamily: fonts.display, fontSize: 16, letterSpacing: 1, color: c.brandPrimary },
  center: { flex: 1, maxWidth: 680, borderRightWidth: 1, borderRightColor: c.divider, overflow: "hidden" },
  rail: { width: 360, flexGrow: 0 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 48, paddingLeft: spacing.lg, paddingRight: 4, borderRadius: radius.pill, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border },
  searchInput: { flex: 1, height: "100%", color: c.onSurface, fontFamily: fonts.body, fontSize: 15, outlineStyle: "none" } as any,
  searchBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.lg, gap: spacing.sm },
  ctaCard: { borderColor: c.brandPrimary, backgroundColor: c.brandSecondary },
  cardKicker: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 2, color: c.brandPrimary },
  ctaTitle: { fontFamily: fonts.display, fontSize: 22, lineHeight: 26, color: c.onSurface },
  ctaText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.onSurfaceSecondary, marginBottom: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.xs, borderRadius: radius.md },
  rowHover: { backgroundColor: c.surfaceTertiary },
  rowIcon: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: c.brandSecondary, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 19, color: c.onSurface },
  rowSub: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
  thumb: { width: 56, height: 56, borderRadius: radius.md, backgroundColor: c.surfaceTertiary },
  more: { minHeight: 36, justifyContent: "center" },
  moreText: { fontFamily: fonts.bodySemi, fontSize: 14, color: c.brandPrimary },
  footer: { fontFamily: fonts.body, fontSize: 12, color: c.muted, textAlign: "center" },
}));
