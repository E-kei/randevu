import React, { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@/src/components/Icon";

import { api, mediaUrl, profileShareUrl, User } from "@/src/api";
import { useShareLink } from "@/src/sharePost";
import { CreatorShowcase } from "@/src/components/CreatorShowcase";
import { useAuth } from "@/src/auth";
import { fonts, images, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { FeedList } from "@/src/components/FeedList";
import { PressableScale } from "@/src/components/PressableScale";
import { Avatar, Button, Segmented, Tag } from "@/src/components/ui";
import { TypewriterText } from "@/src/components/TypewriterText";
import { ModerationSheet, Sheet } from "@/src/components/Sheet";
import { BadgeIcon, BadgePill } from "@/src/components/Badge";
import { BADGES } from "@/src/badges";
import { pickAndUploadSquareImage } from "@/src/pickImage";

export default function Profile() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { user: me, setUser } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tab, setTab] = useState("all");
  const [busy, setBusy] = useState(false);
  const [dmBusy, setDmBusy] = useState(false);
  const [modTarget, setModTarget] = useState<{ type: "user"; id: string; userId: string; username: string } | null>(null);
  const q = useQuery({ queryKey: ["user", id], queryFn: () => api<User>(`/users/${id}`) });
  const isMe = me?.id === id;
  const isAdmin = me?.role === "admin";
  const [manage, setManage] = useState(false);
  const [badgeBusy, setBadgeBusy] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  const changePhoto = async () => {
    if (!isMe) return;
    setPhotoBusy(true);
    try {
      const path = await pickAndUploadSquareImage(toast, "Allow photo access to set a profile picture");
      if (!path) return;
      const nu = await api<User>("/users/me", { method: "PUT", body: { avatar_path: path } });
      setUser(nu);
      qc.setQueryData(["user", id], nu);
      qc.invalidateQueries({ queryKey: ["posts"] });
      toast("Profile picture updated", { type: "success" });
    } catch (e: any) {
      toast(e.message ?? "Upload failed", { type: "error" });
    } finally {
      setPhotoBusy(false);
    }
  };

  const toggleBadge = async (badge: string, award: boolean) => {
    setBadgeBusy(badge);
    try {
      const nu = await api<User>(`/admin/users/${id}/badges`, { method: "POST", body: { badge, award } });
      qc.setQueryData(["user", id], nu);
      qc.invalidateQueries({ queryKey: ["posts"] });
      if (isMe) setUser(nu);
      Haptics.selectionAsync().catch(() => {});
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setBadgeBusy(null);
    }
  };

  const unblock = async () => {
    try {
      await api(`/users/${id}/block`, { method: "POST" });
      qc.invalidateQueries({ queryKey: ["user", id] });
      qc.invalidateQueries({ queryKey: ["posts"] });
      toast("Unblocked", { type: "success" });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
  };

  const shareLink = useShareLink();
  const shareProfile = () => u && shareLink(profileShareUrl(u.id), `@${u.username} on Randevu`, "Profile link copied");
  const message = async () => {
    setDmBusy(true);
    try {
      const t = await api<{ id: string }>("/dms/start", { method: "POST", body: { user_id: id } });
      router.push(`/dm/${t.id}`);
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setDmBusy(false);
    }
  };

  const follow = async () => {
    setBusy(true);
    try {
      const r = await api<{ following: boolean; followers: number }>(`/users/${id}/follow`, { method: "POST" });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      qc.setQueryData<User>(["user", id], (u) => (u ? { ...u, is_following: r.following, followers: r.followers } : u));
      qc.invalidateQueries({ queryKey: ["posts", { sort: "foryou" }] });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };

  const u = q.data;
  const params: Record<string, string> = { author_id: id, ...(tab === "all" ? {} : { category: tab }) };

  const header = u ? (
    <View>
      <View style={[styles.banner, { paddingTop: insets.top }]}>
        <Image source={{ uri: u.banner_path ? mediaUrl(u.banner_path) : images.esportsHero }} style={styles.fill} contentFit="cover" transition={400} testID="profile-banner" />
        <LinearGradient colors={[colors.scrimClear, colors.surface]} style={styles.fill} />
        <PressableScale testID="profile-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={[styles.back, { top: insets.top + spacing.xs }]}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </PressableScale>
      </View>
      <View style={styles.info}>
        <Animated.View entering={ZoomIn.springify()}>
          <PressableScale testID="profile-avatar" disabled={!isMe || photoBusy} onPress={changePhoto} style={styles.avatarRing} accessibilityLabel={isMe ? "Change profile picture" : undefined}>
            <Avatar name={u.username} color={u.avatar_color} photo={u.avatar_path} size={84} />
            {isMe ? (
              <View style={styles.camera}>
                {photoBusy ? <ActivityIndicator size="small" color={colors.onBrandPrimary} /> : <Ionicons name="camera" size={14} color={colors.onBrandPrimary} />}
              </View>
            ) : null}
          </PressableScale>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(100)} style={styles.nameRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} testID="profile-username">
              @{u.username}
              {u.verified ? <Text style={{ color: colors.brandPrimary }}> ✓</Text> : null}
              {u.featured_badge ? <Text> </Text> : null}
              <BadgeIcon id={u.featured_badge} size={22} testID="profile-featured-badge" />
            </Text>
            {u.role === "admin" ? <Tag label="ADMIN" icon="shield-checkmark" /> : null}
          </View>
          {isMe ? (
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <Button testID="profile-edit-button" small variant="ghost" label="Edit" icon="create-outline" onPress={() => router.push("/edit-profile")} />
              <Button testID="profile-settings-button" small variant="ghost" label="" icon="settings-outline" onPress={() => router.push("/settings")} />
              <Button testID="profile-share-button" small variant="ghost" label="" icon="share-social-outline" onPress={shareProfile} />
            </View>
          ) : u.is_blocked ? (
            <Button testID="profile-unblock-button" small variant="ghost" label="Unblock" icon="ban-outline" onPress={unblock} />
          ) : (
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <Button testID="profile-follow-button" small variant={u.is_following ? "ghost" : "primary"} label={u.is_following ? "Following" : "Follow"} loading={busy} onPress={follow} />
              <Button testID="profile-message-button" small variant="ghost" label="Message" icon="mail-outline" loading={dmBusy} onPress={message} />
              <Button testID="profile-share-button" small variant="ghost" label="" icon="share-social-outline" onPress={shareProfile} />
              <Button testID="profile-more-button" small variant="ghost" label="" icon="ellipsis-horizontal" onPress={() => setModTarget({ type: "user", id: u.id, userId: u.id, username: u.username })} />
            </View>
          )}
        </Animated.View>
        {u.badges.length > 0 || isAdmin ? (
          <View style={styles.badges} testID="profile-badges">
            {u.badges.map((b) => (
              <BadgePill key={b} id={b} testID={`profile-badge-${b}`} selected={b === u.featured_badge} />
            ))}
            {isAdmin ? (
              <Button testID="profile-manage-badges" small variant="ghost" icon="ribbon-outline" label="Manage badges" onPress={() => setManage(true)} />
            ) : null}
          </View>
        ) : null}
        {u.bio ? <TypewriterText id={`bio-${u.id}`} text={u.bio} style={styles.bio} /> : null}
        <Animated.View entering={FadeInDown.delay(200)} style={styles.stats}>
          {[
            ["POSTS", u.posts],
            ["FOLLOWERS", u.followers],
            ["FOLLOWING", u.following],
          ].map(([l, v]) => (
            <View key={l as string} style={styles.stat}>
              <Text style={styles.statNum} testID={`profile-stat-${(l as string).toLowerCase()}`}>
                {v}
              </Text>
              <Text style={styles.statLabel}>{l}</Text>
            </View>
          ))}
        </Animated.View>
        {u.games.length > 0 && (
          <View style={styles.games}>
            {u.games.map((g) => (
              <Tag key={g} label={g.toUpperCase()} icon="game-controller" />
            ))}
          </View>
        )}
        {u.badges.includes("creator") ? <CreatorShowcase userId={u.id} isMe={isMe} /> : null}
        <View style={{ marginTop: spacing.lg, marginBottom: spacing.md }}>
          <Segmented
            testID="profile-tabs"
            value={tab}
            onChange={setTab}
            options={[
              { key: "all", label: "Posts" },
              { key: "highlight", label: "Clips" },
              { key: "lfg", label: "LFG" },
            ]}
          />
        </View>
      </View>
    </View>
  ) : undefined;

  if (q.isLoading) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={colors.brandPrimary} />
      </View>
    );
  }
  if (!u) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center", gap: spacing.md }]}>
        <Text style={styles.bio}>Player not found</Text>
        <Button testID="profile-go-home" label="Go home" variant="ghost" onPress={() => router.replace("/")} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <FeedList
        key={tab}
        testID="profile-feed"
        params={params}
        header={header}
        bottomPad={insets.bottom + spacing.xl}
        empty={{ icon: "albums", title: "Nothing here yet", text: isMe ? "Your posts will show up here. Drop your first one." : u.is_blocked ? "You blocked this player. Unblock to see their posts." : "This player hasn't posted here yet." }}
      />
      <ModerationSheet target={modTarget} onClose={() => setModTarget(null)} />
      {isAdmin ? (
        <Sheet visible={manage} onClose={() => setManage(false)} title={`Badges for @${u.username}`} testID="manage-badges-sheet">
          <Text style={styles.sheetHint}>Tap to award or remove. The player gets a notification and can pick which badge shows beside their name.</Text>
          <View style={styles.badges}>
            {BADGES.map((b) => {
              const has = u.badges.includes(b.id);
              return (
                <View key={b.id} style={badgeBusy === b.id ? { opacity: 0.5 } : undefined}>
                  <BadgePill id={b.id} selected={has} dim={!has} testID={`award-badge-${b.id}`} onPress={() => !badgeBusy && toggleBadge(b.id, !has)} />
                </View>
              );
            })}
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  banner: { height: 180 },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  back: { position: "absolute", left: spacing.sm, width: 44, height: 44, borderRadius: 22, backgroundColor: c.overlay, alignItems: "center", justifyContent: "center" },
  info: { paddingHorizontal: spacing.lg, marginTop: -48 },
  avatarRing: { width: 94, height: 94, borderRadius: 47, borderWidth: 3, borderColor: c.surface, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
  nameRow: { flexDirection: "row", alignItems: "center", marginTop: spacing.md, gap: spacing.sm },
  name: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface, marginBottom: 4 },
  bio: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.onSurfaceSecondary, marginTop: spacing.sm },
  stats: { flexDirection: "row", marginTop: spacing.lg, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, paddingVertical: spacing.md },
  stat: { flex: 1, alignItems: "center" },
  statNum: { fontFamily: fonts.display, fontSize: 26, color: c.brandPrimary, lineHeight: 28 },
  statLabel: { fontFamily: fonts.display, fontSize: 11, letterSpacing: 1.5, color: c.muted },
  games: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md },
  badges: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm, marginTop: spacing.sm },
  camera: { position: "absolute", right: 2, bottom: 2, width: 28, height: 28, borderRadius: 14, backgroundColor: c.brandPrimary, borderWidth: 2, borderColor: c.surface, alignItems: "center", justifyContent: "center" },
  sheetHint: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.onSurfaceSecondary, marginBottom: spacing.md },
}));
