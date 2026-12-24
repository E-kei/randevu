import React, { useEffect, useState } from "react";
import { EmoteText, hasEmotes } from "@/src/components/EmoteText";
import { Platform, Pressable, Share, Text, View } from "react-native";
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSequence, withSpring } from "react-native-reanimated";
import { useRouter } from "expo-router";
import * as Linking from "expo-linking";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { formatDistanceToNowStrict } from "date-fns";
import { Ionicons } from "@/src/components/Icon";

import { api, Lfg, Post, requireLogin } from "@/src/api";
import { useAuth } from "@/src/auth";
import { CATEGORY_META } from "@/src/games";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { sz } from "@/src/scale";
import { useToast } from "@/src/toast";
import { PressableScale } from "@/src/components/PressableScale";
import { TypewriterText } from "@/src/components/TypewriterText";
import { MediaView } from "@/src/components/MediaView";
import { Avatar, Button, Tag } from "@/src/components/ui";
import { BadgeIcon } from "@/src/components/Badge";
import { SquadLogo } from "@/src/components/SquadLogo";

import { useIsVisible } from "@/src/visibility";
import { LatestComment, QuickReply } from "@/src/components/QuickReply";
import { ModerationSheet } from "@/src/components/Sheet";
import { useSharePost } from "@/src/sharePost";
import { HotTag } from "@/src/components/HotTag";

export const ago = (iso: string) => formatDistanceToNowStrict(new Date(iso), { addSuffix: false }).replace(/ (\w)\w*$/, "$1");

export function LikeButton({ post, vertical }: { post: Post; vertical?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [liked, setLiked] = useState(post.liked);
  const [count, setCount] = useState(post.like_count);
  const s = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  useEffect(() => {
    setLiked(post.liked);
    setCount(post.like_count);
  }, [post.liked, post.like_count]);
  const toggle = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    s.value = withSequence(withSpring(1.35, { damping: 6, stiffness: 400 }), withSpring(1));
    const next = !liked;
    setLiked(next);
    setCount((c) => c + (next ? 1 : -1));
    try {
      const r = await api<{ liked: boolean; like_count: number }>(`/posts/${post.id}/like`, { method: "POST" });
      setLiked(r.liked);
      setCount(r.like_count);
    } catch {
      setLiked(!next);
      setCount((c) => c + (next ? -1 : 1));
    }
  };
  return (
    <Pressable testID={`like-button-${post.id}`} onPress={toggle} style={[styles.action, vertical && styles.actionVertical]} hitSlop={8}>
      <Animated.View style={a}>
        <Ionicons name={liked ? "heart" : "heart-outline"} size={vertical ? 30 : 20} color={liked ? colors.brandPrimary : vertical ? colors.onSurface : colors.muted} />
      </Animated.View>
      <Text style={[styles.actionText, liked && { color: colors.brandPrimary }]} testID={`like-count-${post.id}`}>
        {count}
      </Text>
    </Pressable>
  );
}

export function LfgBlock({ post, isAuthor }: { post: Post; isAuthor: boolean }) {
  const styles = useStyles();
  const toast = useToast();
  const router = useRouter();
  const [lfg, setLfg] = useState<Lfg>(post.lfg!);
  const [busy, setBusy] = useState(false);
  useEffect(() => setLfg(post.lfg!), [post.lfg]);
  const full = lfg.joined_count >= lfg.slots;
  const [inviting, setInviting] = useState(false);
  const invite = async () => {
    setInviting(true);
    try {
      const { code } = await api<{ code: string }>(`/squads/${post.id}/invite`, { method: "POST" });
      const url = Linking.createURL(`/invite/${code}`);
      const message = `Join my ${post.game} squad on Randevu: "${post.title || "Squad"}"\n${url}\nInvite code: ${code}`;
      if (Platform.OS === "web" && !(globalThis as any).navigator?.share) {
        await Clipboard.setStringAsync(message);
        toast("Invite link copied. Paste it to your friends!", { type: "success" });
      } else {
        await Share.share({ message });
      }
    } catch (e: any) {
      if (e?.message) toast(e.message, { type: "error" });
    } finally {
      setInviting(false);
    }
  };
  const join = async () => {
    setBusy(true);
    try {
      const p = await api<Post>(`/posts/${post.id}/join`, { method: "POST" });
      setLfg(p.lfg!);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast(p.lfg!.is_joined ? "You're in the squad. GLHF!" : "You left the squad", { type: "success" });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.lfg}>
      <View style={styles.lfgTags}>
        <Tag label={lfg.platform.toUpperCase()} icon="game-controller" />
        {lfg.rank ? <Tag label={lfg.rank.toUpperCase()} icon="medal" /> : null}
        <Tag label={lfg.mic ? "MIC ON" : "NO MIC"} icon={lfg.mic ? "mic" : "mic-off"} />
      </View>
      <View style={styles.lfgRow}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <SquadLogo path={post.squad_logo_path} size={44} testID={`lfg-logo-${post.id}`} />
          <View>
          <Text style={styles.slots} testID={`lfg-slots-${post.id}`}>
            {lfg.joined_count}/{lfg.slots}
          </Text>
          <Text style={styles.slotsLabel}>SQUAD FILLED</Text>
          </View>
        </View>
        {isAuthor ? (
          <Tag label="YOUR SQUAD" icon="star" />
        ) : (
          <Button
            testID={`lfg-join-button-${post.id}`}
            small
            label={lfg.is_joined ? "Leave" : full ? "Full" : "Join Squad"}
            variant={lfg.is_joined ? "ghost" : "primary"}
            disabled={!lfg.is_joined && full}
            loading={busy}
            onPress={join}
          />
        )}
      </View>
      {(isAuthor || lfg.is_joined) && (
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button testID={`lfg-chat-button-${post.id}`} small variant="secondary" icon="chatbubbles" label="Squad chat" onPress={() => router.push(`/squad/${post.id}`)} />
          </View>
          {isAuthor ? (
            <View style={{ flex: 1 }}>
              <Button testID={`lfg-invite-button-${post.id}`} small variant="ghost" icon="link" label="Invite" loading={inviting} onPress={invite} />
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

function SolvedButton({ post }: { post: Post }) {
  const toast = useToast();
  const [solved, setSolved] = useState(post.solved);
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ marginTop: spacing.md }}>
      <Button
        testID={`help-solve-button-${post.id}`}
        small
        variant={solved ? "ghost" : "secondary"}
        icon={solved ? "refresh" : "checkmark-circle"}
        label={solved ? "Mark unsolved" : "Mark solved"}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            const p = await api<Post>(`/posts/${post.id}/solve`, { method: "POST" });
            setSolved(p.solved);
            toast(p.solved ? "Marked as solved. Glad you got unstuck!" : "Reopened for answers", { type: "success" });
          } catch (e: any) {
            toast(e.message, { type: "error" });
          } finally {
            setBusy(false);
          }
        }}
      />
    </View>
  );
}

type Props = { post: Post; index?: number; full?: boolean; variant?: "feed" | "thread"; hot?: boolean };

export function PostCard({ post, index = 0, full = false, variant = "feed", hot = false }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const meta = CATEGORY_META[post.category] ?? CATEGORY_META.general;
  const visible = useIsVisible(post.id);
  const open = () => !full && router.push(`/post/${post.id}`);
  const openGame = () => router.push({ pathname: "/game/[name]", params: { name: post.game } });
  const [replying, setReplying] = useState(false);
  const sharePost = useSharePost();
  const [commentCount, setCommentCount] = useState(post.comment_count);
  const [latest, setLatest] = useState(post.latest_comment);
  const [modTarget, setModTarget] = useState<{ type: "post"; id: string; userId: string; username: string } | null>(null);
  useEffect(() => {
    setCommentCount(post.comment_count);
    setLatest(post.latest_comment);
  }, [post.comment_count, post.latest_comment]);

  if (variant === "thread") {
    return (
      <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 50).springify().damping(18)}>
        <PressableScale testID={`thread-row-${post.id}`} scaleTo={0.98} onPress={open} style={styles.thread}>
          <View style={styles.threadCount}>
            <Text style={styles.threadNum}>{post.comment_count}</Text>
            <Text style={styles.threadNumLabel}>REPLIES</Text>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            {post.game ? <Text style={styles.game}>{post.game.toUpperCase()}</Text> : null}
            <Text style={styles.threadTitle} numberOfLines={2}>
              {post.title}
            </Text>
            <Text style={styles.meta}>
              @{post.author.username} · {ago(post.created_at)} · {post.like_count} likes
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </PressableScale>
      </Animated.View>
    );
  }

  return (
    <Animated.View entering={full ? FadeInDown.springify() : FadeInDown.delay(Math.min(index, 6) * 70).springify().damping(18)}>
      <PressableScale testID={`post-card-${post.id}`} scaleTo={full ? 1 : 0.985} onPress={open} style={[styles.card, full && styles.cardFull]}>
        <View style={styles.head}>
          <Pressable testID={`post-author-${post.id}`} onPress={() => router.push(`/user/${post.author.id}`)} style={styles.authorRow} hitSlop={6}>
            <Avatar name={post.author.username} color={post.author.avatar_color} photo={post.author.avatar_path} size={36} />
            <View>
              <Text style={styles.username}>
                @{post.author.username}
                {post.author.verified ? <Text style={styles.verified}> ✓</Text> : null}
                {post.author.badge ? <Text> </Text> : null}
                <BadgeIcon id={post.author.badge} testID={`post-badge-${post.id}`} />
              </Text>
              <Text style={styles.meta}>
                {ago(post.created_at)} ago
                {post.game ? (
                  <Text style={styles.gameLink} onPress={openGame} testID={`post-game-link-${post.id}`}>
                    {` · ${post.game}`}
                  </Text>
                ) : null}
              </Text>
            </View>
          </Pressable>
          <View style={styles.tags}>
            {hot ? <HotTag testID={`post-hot-${post.id}`} /> : null}
            {post.category === "help" && post.solved ? <Tag label="SOLVED" icon="checkmark-circle" /> : null}
            <Tag label={post.category === "help" ? (post.help_type === "guide" ? "GUIDE" : "STUCK") : meta.label} icon={post.category === "help" && post.help_type === "guide" ? "school" : meta.icon} />
          </View>
        </View>
        {post.title ? (
          <Text style={[styles.title, full && { fontSize: sz(26), lineHeight: sz(30) }]} testID={`post-title-${post.id}`}>
            {hasEmotes(post.emote_urls) ? <EmoteText text={post.title} urls={post.emote_urls} size={full ? 30 : 24} /> : post.title}
          </Text>
        ) : null}
        {post.body && hasEmotes(post.emote_urls) ? (
          <EmoteText text={post.body} urls={post.emote_urls} style={styles.body} numberOfLines={full ? undefined : 5} testID={`post-body-${post.id}`} />
        ) : post.body ? (
          <TypewriterText
            id={`${post.id}${full ? "-full" : ""}`}
            text={post.body}
            style={styles.body}
            numberOfLines={full ? undefined : 5}
            active={visible}
            delay={full ? 200 : Math.min(index, 6) * 70}
            testID={`post-body-${post.id}`}
          />
        ) : null}
        <MediaView post={post} />
        {post.lfg ? <LfgBlock post={post} isAuthor={post.author.id === user?.id} /> : null}
        {full && post.category === "help" && post.author.id === user?.id ? <SolvedButton post={post} /> : null}
        {!full && latest ? <LatestComment username={latest.username} body={latest.body} /> : null}
        <View style={styles.actions}>
          <LikeButton post={post} />
          <Pressable
            testID={`comment-button-${post.id}`}
            style={styles.action}
            hitSlop={8}
            onPress={() => requireLogin() && (full ? router.setParams({ focus: "1" }) : setReplying((r) => !r))}
          >
            <Ionicons name={replying ? "chatbubble" : "chatbubble-outline"} size={19} color={replying ? colors.brandPrimary : colors.muted} />
            <Text style={[styles.actionText, replying && { color: colors.brandPrimary }]} testID={`comment-count-${post.id}`}>
              {commentCount}
            </Text>
          </Pressable>
          <Pressable
            testID={`share-button-${post.id}`}
            style={styles.action}
            hitSlop={8}
            accessibilityLabel="Share post link"
            onPress={() => sharePost.share(post)}
          >
            <Ionicons name="share-social-outline" size={19} color={colors.muted} />
          </Pressable>
          <Pressable testID={`copy-link-button-${post.id}`} style={styles.action} hitSlop={8} accessibilityLabel="Copy post link" onPress={() => sharePost.copy(post)}>
            <Ionicons name="link-outline" size={19} color={colors.muted} />
          </Pressable>
          {post.author.id !== user?.id ? (
            <Pressable testID={`post-more-button-${post.id}`} style={[styles.action, { marginLeft: "auto", minWidth: 36, justifyContent: "flex-end" }]} hitSlop={8} onPress={() => setModTarget({ type: "post", id: post.id, userId: post.author.id, username: post.author.username })}>
              <Ionicons name="ellipsis-horizontal" size={19} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        {!full && replying ? (
          <QuickReply
            post={post}
            onSent={(c) => {
              setCommentCount((n) => n + 1);
              setLatest({ username: c.author.username, body: c.body, created_at: c.created_at });
              setReplying(false);
            }}
          />
        ) : null}
      </PressableScale>
      <ModerationSheet target={modTarget} onClose={() => setModTarget(null)} />
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    backgroundColor: c.surfaceSecondary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  cardFull: { marginHorizontal: 0, borderRadius: 0, borderWidth: 0, borderBottomWidth: 1, backgroundColor: c.surface },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  authorRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, flexShrink: 1 },
  username: { fontFamily: fonts.bodySemi, color: c.onSurface, fontSize: 14 },
  meta: { fontFamily: fonts.body, color: c.muted, fontSize: 12 },
  title: { fontFamily: fonts.display, fontSize: 21, lineHeight: 25, color: c.onSurface, marginTop: spacing.md },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: c.onSurfaceSecondary, marginTop: spacing.sm },
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.xl, marginTop: spacing.md },
  action: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36 },
  actionVertical: { flexDirection: "column", gap: 2, minHeight: 56 },
  tags: { flexDirection: "row", gap: spacing.xs, flexShrink: 0 },
  gameLink: { color: c.brandPrimary, fontFamily: fonts.bodyMedium },
  verified: { color: c.brandPrimary, fontFamily: fonts.bodySemi },
  actionText: { fontFamily: fonts.displaySemi, fontSize: 16, color: c.muted },
  lfg: { marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, gap: spacing.md },
  lfgTags: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  lfgRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  slots: { fontFamily: fonts.display, fontSize: 28, lineHeight: 30, color: c.brandPrimary },
  slotsLabel: { fontFamily: fonts.display, fontSize: 11, letterSpacing: 1.5, color: c.muted },
  thread: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
    backgroundColor: c.surface,
  },
  threadCount: { width: 56, alignItems: "center", paddingVertical: spacing.sm, borderRadius: radius.md, backgroundColor: c.brandSecondary },
  threadNum: { fontFamily: fonts.display, fontSize: 24, lineHeight: 26, color: c.brandPrimary },
  threadNumLabel: { fontFamily: fonts.display, fontSize: 9, letterSpacing: 1, color: c.onBrandSecondary },
  threadTitle: { fontFamily: fonts.display, fontSize: 18, lineHeight: 21, color: c.onSurface },
  game: { fontFamily: fonts.display, fontSize: 11, letterSpacing: 1.5, color: c.brandPrimary },
}));
