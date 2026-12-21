import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, LayoutChangeEvent, Platform, Pressable, Share, Text, View, ViewToken } from "react-native";
import { useRouter } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import { WebView } from "react-native-webview";
import * as WebBrowser from "expo-web-browser";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { Ionicons } from "@/src/components/Icon";

import { api, mediaUrl, Post } from "@/src/api";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { youtubeId } from "@/src/components/MediaView";
import { LikeButton } from "@/src/components/PostCard";
import { useSharePost } from "@/src/sharePost";
import { AdSlot, useShowAds } from "@/src/components/AdSlot";
import { TypewriterText } from "@/src/components/TypewriterText";
import { Avatar, Button, EmptyState } from "@/src/components/ui";
import { BadgeIcon } from "@/src/components/Badge";


const PAGE = 10;

function ReelVideo({ uri, active, muted }: { uri: string; active: boolean; muted: boolean }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = muted;
  });
  useEffect(() => {
    if (active) player.play();
    else player.pause();
  }, [active, player]);
  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);
  return <VideoView player={player} style={{ width: "100%", height: "100%" }} contentFit="contain" nativeControls={false} />;
}

function ReelMedia({ post, active, muted }: { post: Post; active: boolean; muted: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  if (post.media_path && post.media_type === "video") return <ReelVideo uri={mediaUrl(post.media_path)} active={active} muted={muted} />;
  if (post.media_path && post.media_type === "image") return <Image source={{ uri: mediaUrl(post.media_path) }} style={styles.fill} contentFit="contain" transition={300} />;
  const yt = post.video_url ? youtubeId(post.video_url) : null;
  if (yt && active && Platform.OS !== "web") {
    return (
      <WebView
        testID={`reel-embed-${post.id}`}
        style={{ flex: 1, backgroundColor: colors.surface }}
        source={{ uri: `https://www.youtube.com/embed/${yt}?autoplay=1&mute=${muted ? 1 : 0}&playsinline=1&loop=1&playlist=${yt}&modestbranding=1&rel=0` }}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
      />
    );
  }
  return (
    <Pressable testID={`reel-open-link-${post.id}`} style={styles.fill} onPress={() => post.video_url && WebBrowser.openBrowserAsync(post.video_url)}>
      {yt ? <Image source={{ uri: `https://img.youtube.com/vi/${yt}/hqdefault.jpg` }} style={styles.fill} contentFit="cover" /> : null}
      <View style={styles.playBig}>
        <Ionicons name={/twitch/i.test(post.video_url ?? "") ? "logo-twitch" : "play"} size={34} color={colors.onBrandPrimary} />
      </View>
    </Pressable>
  );
}

function Reel({ post, height, active, muted, bottomPad, onToggleMute }: { post: Post; height: number; active: boolean; muted: boolean; bottomPad: number; onToggleMute: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const sharePost = useSharePost();
  const router = useRouter();
  return (
    <View style={[styles.reel, { height }]} testID={`reel-${post.id}`}>
      <ReelMedia post={post} active={active} muted={muted} />
      <LinearGradient pointerEvents="none" colors={[colors.scrimClear, colors.scrim]} style={styles.scrim} />
      {active && (
        <Animated.View entering={FadeInDown.springify().damping(18)} style={[styles.info, { paddingBottom: bottomPad + spacing.lg }]}>
          <Pressable testID={`reel-author-${post.id}`} style={styles.authorRow} onPress={() => router.push(`/user/${post.author.id}`)}>
            <Avatar name={post.author.username} color={post.author.avatar_color} photo={post.author.avatar_path} size={36} />
            <Text style={styles.author}>@{post.author.username}</Text>
            <BadgeIcon id={post.author.badge} size={16} />
          </Pressable>
          {post.game ? (
            <Text style={styles.game} onPress={() => router.push({ pathname: "/game/[name]", params: { name: post.game } })}>
              {post.game.toUpperCase()}
            </Text>
          ) : null}
          {post.title ? <Text style={styles.title}>{post.title}</Text> : null}
          {post.body ? <TypewriterText id={`reel-${post.id}`} text={post.body} style={styles.body} numberOfLines={3} active={active} /> : null}
        </Animated.View>
      )}
      <View style={[styles.rail, { bottom: bottomPad + spacing.xl }]}>
        <LikeButton post={post} vertical />
        <Pressable testID={`reel-comments-${post.id}`} style={styles.railBtn} onPress={() => router.push(`/post/${post.id}`)}>
          <Ionicons name="chatbubble-ellipses-outline" size={28} color={colors.onSurface} />
          <Text style={styles.railText}>{post.comment_count}</Text>
        </Pressable>
        <Pressable
          testID={`reel-share-${post.id}`}
          style={styles.railBtn}
          onPress={() => sharePost.share(post)}
        >
          <Ionicons name="paper-plane-outline" size={26} color={colors.onSurface} />
        </Pressable>
        <Pressable testID={`reel-mute-${post.id}`} style={styles.railBtn} onPress={onToggleMute}>
          <Ionicons name={muted ? "volume-mute" : "volume-high"} size={26} color={colors.onSurface} />
        </Pressable>
      </View>
    </View>
  );
}

export function Reels({ bottomPad, topPad }: { bottomPad: number; topPad: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [height, setHeight] = useState(0);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [muted, setMuted] = useState(Platform.OS === "web");
  const q = useInfiniteQuery({
    queryKey: ["posts", { category: "highlight", reels: "1" }],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<Post[]>(`/posts?category=highlight&limit=${PAGE}&skip=${pageParam}`),
    getNextPageParam: (last, all) => (last.length < PAGE ? undefined : all.length * PAGE),
  });
  const posts = q.data?.pages.flat() ?? [];
  const showAds = useShowAds("clips");
  // A full-screen sponsored page after every 4 clips.
  const items: (Post | { ad: true; id: string })[] = showAds
    ? posts.flatMap((p, i) => ((i + 1) % 4 === 0 ? [p, { ad: true as const, id: `ad-${i}` }] : [p]))
    : posts;
  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    if (viewableItems[0]) setActiveId(String(viewableItems[0].key));
  }).current;
  const viewConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;

  return (
    <View style={styles.root} onLayout={(e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height)}>
      {q.isLoading || height === 0 ? (
        <ActivityIndicator color={colors.brandPrimary} style={{ flex: 1 }} />
      ) : posts.length === 0 ? (
        <View style={{ flex: 1, justifyContent: "center" }}>
          <EmptyState
            testID="reels-empty"
            icon="videocam"
            title="No clips yet"
            text="Upload your first clutch moment or paste a YouTube or Twitch link."
            action={<Button testID="reels-empty-upload" label="Upload clip" onPress={() => router.push({ pathname: "/compose", params: { category: "highlight" } })} />}
          />
        </View>
      ) : (
        <FlatList
          testID="reels-list"
          data={items}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) =>
            "ad" in item ? (
              <AdSlot placement="clips" testID={`clips-${item.id}`} height={height} />
            ) : (
            <Reel
              post={item}
              height={height}
              active={(activeId ?? posts[0]?.id) === item.id}
              muted={muted}
              bottomPad={bottomPad}
              onToggleMute={() => setMuted((m) => !m)}
            />
            )
          }
          pagingEnabled
          snapToInterval={height}
          decelerationRate="fast"
          showsVerticalScrollIndicator={false}
          getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={viewConfig}
          onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
          onEndReachedThreshold={1.5}
          windowSize={3}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
        />
      )}
      <Animated.View entering={FadeIn.duration(500)} style={[styles.top, { paddingTop: topPad + spacing.sm }]} pointerEvents="box-none">
        <View>
          <Text style={styles.kicker}>HIGHLIGHTS</Text>
          <Text style={styles.heading} testID="screen-title">
            Clips
          </Text>
        </View>
        <Pressable testID="clips-upload-button" onPress={() => router.push({ pathname: "/compose", params: { category: "highlight" } })} style={styles.uploadBtn}>
          <Ionicons name="add" size={20} color={colors.onBrandPrimary} />
          <Text style={styles.uploadText}>CLIP</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  reel: { width: "100%", backgroundColor: c.surface, justifyContent: "center", overflow: "hidden" },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  scrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: "45%" },
  playBig: { width: 76, height: 76, borderRadius: 38, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", paddingLeft: 4 },
  info: { position: "absolute", left: spacing.lg, right: 88, bottom: 0, gap: spacing.xs },
  authorRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, alignSelf: "flex-start", minHeight: 44 },
  author: { fontFamily: fonts.bodySemi, color: c.onSurface, fontSize: 15 },
  game: { fontFamily: fonts.display, color: c.brandPrimary, fontSize: 13, letterSpacing: 1.5 },
  title: { fontFamily: fonts.display, color: c.onSurface, fontSize: 24, lineHeight: 27 },
  body: { fontFamily: fonts.body, color: c.onSurfaceSecondary, fontSize: 14, lineHeight: 21 },
  rail: { position: "absolute", right: spacing.md, alignItems: "center", gap: spacing.md },
  railBtn: { alignItems: "center", gap: 2, minHeight: 52, minWidth: 52, justifyContent: "center" },
  railText: { fontFamily: fonts.displaySemi, fontSize: 15, color: c.onSurface },
  top: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingHorizontal: spacing.lg },
  kicker: { fontFamily: fonts.display, color: c.brandPrimary, fontSize: 13, letterSpacing: 2 },
  heading: { fontFamily: fonts.display, color: c.onSurface, fontSize: 32, lineHeight: 36 },
  uploadBtn: { flexDirection: "row", alignItems: "center", gap: 4, height: 40, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: c.brandPrimary },
  uploadText: { fontFamily: fonts.display, fontSize: 15, letterSpacing: 1, color: c.onBrandPrimary },
}));
