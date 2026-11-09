import React from "react";
import { Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import * as WebBrowser from "expo-web-browser";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { mediaUrl, Post } from "@/src/api";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { PressableScale } from "@/src/components/PressableScale";

export function youtubeId(url: string) {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}

export function ClipPlayer({ uri, testID }: { uri: string; testID?: string }) {
  const styles = useStyles();
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
  });
  return <VideoView testID={testID} player={player} style={styles.video} nativeControls contentFit="contain" />;
}

export function MediaView({ post }: { post: Pick<Post, "id" | "media_path" | "media_type" | "video_url"> }) {
  const styles = useStyles();
  const { colors } = useTheme();
  if (post.media_path && post.media_type === "image") {
    return (
      <Image testID={`post-image-${post.id}`} source={{ uri: mediaUrl(post.media_path) }} style={styles.media} contentFit="cover" transition={300} />
    );
  }
  if (post.media_path && post.media_type === "video") {
    return (
      <View style={styles.media}>
        <ClipPlayer uri={mediaUrl(post.media_path)} testID={`post-video-${post.id}`} />
      </View>
    );
  }
  if (post.video_url) {
    const yt = youtubeId(post.video_url);
    const twitch = /twitch\.tv/i.test(post.video_url);
    return (
      <PressableScale testID={`post-video-link-${post.id}`} scaleTo={0.98} onPress={() => WebBrowser.openBrowserAsync(post.video_url!)} style={styles.media}>
        {yt ? (
          <Image source={{ uri: `https://img.youtube.com/vi/${yt}/hqdefault.jpg` }} style={styles.fill} contentFit="cover" transition={300} />
        ) : (
          <View style={[styles.fill, { backgroundColor: colors.surfaceTertiary }]} />
        )}
        <LinearGradient colors={[colors.scrimClear, colors.scrim]} style={styles.fill} />
        <View style={styles.play}>
          <Ionicons name="play" size={26} color={colors.onBrandPrimary} />
        </View>
        <View style={styles.source}>
          <Ionicons name={yt ? "logo-youtube" : twitch ? "logo-twitch" : "link"} size={16} color={colors.onSurface} />
          <Text style={styles.sourceText}>{yt ? "YOUTUBE" : twitch ? "TWITCH" : "WATCH"}</Text>
        </View>
      </PressableScale>
    );
  }
  return null;
}

const useStyles = makeStyles((c) => ({
  media: { width: "100%", aspectRatio: 16 / 9, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.surfaceTertiary, marginTop: spacing.md },
  video: { width: "100%", height: "100%" },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  play: {
    position: "absolute",
    alignSelf: "center",
    top: "50%",
    marginTop: -28,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: c.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 3,
  },
  source: { position: "absolute", left: spacing.md, bottom: spacing.md, flexDirection: "row", alignItems: "center", gap: 6 },
  sourceText: { fontFamily: fonts.display, color: c.onSurface, fontSize: 13, letterSpacing: 1.5 },
}));
