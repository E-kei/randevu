import React from "react";
import { ActivityIndicator, FlatList, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown, FadeInRight } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@/src/components/Icon";

import { api, mediaUrl, Post, User } from "@/src/api";
import { useAuth } from "@/src/auth";
import { GAMES } from "@/src/games";
import { fonts, images, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { sz } from "@/src/scale";
import { useToast } from "@/src/toast";
import { youtubeId } from "@/src/components/MediaView";
import { PostCard } from "@/src/components/PostCard";
import { PressableScale } from "@/src/components/PressableScale";
import { TypewriterText } from "@/src/components/TypewriterText";
import { Button } from "@/src/components/ui";

const HERO = [images.esportsHero, images.neonSetup, images.esportsCard, images.retroCover];

function usePosts(game: string, category: string, sort = "top", limit = 5) {
  return useQuery({
    queryKey: ["posts", { hub: game, category, sort, limit }],
    queryFn: () => api<Post[]>(`/posts?category=${category}&game=${encodeURIComponent(game)}&sort=${sort}&limit=${limit}`),
  });
}

function Section({ title, icon, children, action }: { title: string; icon: string; children: React.ReactNode; action?: { label: string; onPress: () => void; testID: string } }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={{ marginTop: spacing.xl }}>
      <View style={styles.sectionHead}>
        <Ionicons name={icon as any} size={16} color={colors.brandPrimary} />
        <Text style={styles.sectionTitle}>{title}</Text>
        {action ? (
          <Text testID={action.testID} style={styles.sectionAction} onPress={action.onPress}>
            {action.label}
          </Text>
        ) : null}
      </View>
      {children}
    </Animated.View>
  );
}

function Empty({ text, onPress, testID }: { text: string; onPress: () => void; testID: string }) {
  const styles = useStyles();
  return (
    <PressableScale testID={testID} onPress={onPress} style={styles.emptyBox}>
      <Text style={styles.emptyText}>{text}</Text>
      <Text style={styles.emptyCta}>+ POST ONE</Text>
    </PressableScale>
  );
}

export default function GameHub() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { user, setUser } = useAuth();
  const { name = "" } = useLocalSearchParams<{ name: string }>();
  const threads = usePosts(name, "forum");
  const clips = usePosts(name, "highlight", "top", 8);
  const squads = usePosts(name, "lfg", "new", 3);
  const news = usePosts(name, "news,esports", "new", 4);
  const help = usePosts(name, "help", "top", 3);
  const following = !!user?.games.some((g) => g.toLowerCase() === name.toLowerCase());
  const hero = HERO[Math.max(0, GAMES.indexOf(name)) % HERO.length];
  const compose = (category: string) => router.push({ pathname: "/compose", params: { category, game: name } });

  const toggleGame = async () => {
    if (!user) return;
    const games = following ? user.games.filter((g) => g.toLowerCase() !== name.toLowerCase()) : [...user.games, name];
    try {
      setUser(await api<User>("/users/me", { method: "PUT", body: { games } }));
      toast(following ? `Removed ${name} from your games` : `${name} added to your For You feed`, { type: "success" });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
  };

  const loading = threads.isLoading || clips.isLoading;

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }} testID="game-hub-scroll">
        <View style={[styles.hero, { paddingTop: insets.top }]}>
          <Image source={{ uri: hero }} style={styles.fill} contentFit="cover" transition={400} />
          <LinearGradient colors={[colors.scrimClear, colors.surface]} style={styles.fill} />
          <PressableScale testID="game-hub-back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={[styles.back, { top: insets.top + spacing.xs }]}>
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </PressableScale>
          <View style={styles.heroBody}>
            <Text style={styles.kicker}>GAME HUB</Text>
            <Text style={styles.heroTitle} testID="game-hub-title">
              {name.toUpperCase()}
            </Text>
            <TypewriterText text={`Top threads, clips, squads and news for ${name} players.`} style={styles.heroText} />
            <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
              <Button testID="game-hub-follow" small variant={following ? "ghost" : "primary"} icon={following ? "checkmark" : "add"} label={following ? "In my games" : "Add to my games"} onPress={toggleGame} />
              <Button testID="game-hub-help" small variant="secondary" icon="help-buoy" label="Help" onPress={() => router.push({ pathname: "/help", params: { game: name } })} />
            </View>
          </View>
        </View>

        {loading ? <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xxl }} /> : null}

        <Section title="TOP THREADS" icon="chatbubbles">
          {threads.data?.length ? (
            threads.data.map((p, i) => <PostCard key={p.id} post={p} index={i} variant="thread" />)
          ) : (
            <Empty testID="game-hub-empty-threads" text={`No ${name} threads yet.`} onPress={() => compose("forum")} />
          )}
        </Section>

        <Section title="CLIPS" icon="play">
          {clips.data?.length ? (
            <FlatList
              testID="game-hub-clips"
              horizontal
              showsHorizontalScrollIndicator={false}
              data={clips.data}
              keyExtractor={(p) => p.id}
              contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md }}
              renderItem={({ item, index }) => {
                const yt = item.video_url ? youtubeId(item.video_url) : null;
                const thumb = item.media_type === "image" && item.media_path ? mediaUrl(item.media_path) : yt ? `https://img.youtube.com/vi/${yt}/hqdefault.jpg` : null;
                return (
                  <Animated.View entering={FadeInRight.delay(index * 60)}>
                    <PressableScale testID={`game-hub-clip-${item.id}`} onPress={() => router.push(`/post/${item.id}`)} style={styles.clip}>
                      {thumb ? <Image source={{ uri: thumb }} style={styles.fill} contentFit="cover" /> : null}
                      <LinearGradient colors={[colors.scrimClear, colors.scrim]} style={styles.fill} />
                      <Ionicons name="play-circle" size={36} color={colors.brandPrimary} style={{ alignSelf: "center", marginTop: sz(60) }} />
                      <Text style={styles.clipTitle} numberOfLines={2}>
                        {item.title || item.body || "Clip"}
                      </Text>
                    </PressableScale>
                  </Animated.View>
                );
              }}
            />
          ) : (
            <Empty testID="game-hub-empty-clips" text="No clips yet." onPress={() => compose("highlight")} />
          )}
        </Section>

        <Section title="SQUADS" icon="people" action={{ label: "SEE ALL", testID: "game-hub-squads-all", onPress: () => router.push("/lfg") }}>
          {squads.data?.length ? squads.data.map((p, i) => <PostCard key={p.id} post={p} index={i} />) : <Empty testID="game-hub-empty-squads" text="No open squads." onPress={() => compose("lfg")} />}
        </Section>

        <Section title="NEWS & ESPORTS" icon="newspaper">
          {news.data?.length ? news.data.map((p, i) => <PostCard key={p.id} post={p} index={i} />) : <Empty testID="game-hub-empty-news" text="No community news yet." onPress={() => compose("news")} />}
        </Section>

        <Section title="HELP & GUIDES" icon="help-buoy" action={{ label: "OPEN HUB", testID: "game-hub-help-all", onPress: () => router.push({ pathname: "/help", params: { game: name } }) }}>
          {help.data?.length ? help.data.map((p, i) => <PostCard key={p.id} post={p} index={i} variant="thread" />) : <Empty testID="game-hub-empty-help" text="No guides yet." onPress={() => compose("help")} />}
        </Section>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  hero: { minHeight: 300, justifyContent: "flex-end" },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  back: { position: "absolute", left: spacing.sm, width: 44, height: 44, borderRadius: 22, backgroundColor: c.overlay, alignItems: "center", justifyContent: "center" },
  heroBody: { paddingHorizontal: spacing.lg, paddingTop: 120 },
  kicker: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 2, color: c.brandPrimary },
  heroTitle: { fontFamily: fonts.display, fontSize: 40, lineHeight: 42, color: c.onSurface },
  heroText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.onSurfaceSecondary, marginTop: spacing.xs },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  sectionTitle: { flex: 1, fontFamily: fonts.display, fontSize: 15, letterSpacing: 2, color: c.onSurface },
  sectionAction: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 1, color: c.brandPrimary, padding: spacing.xs },
  clip: { width: 160, height: 220, borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border },
  clipTitle: { position: "absolute", left: spacing.md, right: spacing.md, bottom: spacing.md, fontFamily: fonts.display, fontSize: 16, lineHeight: 18, color: c.onSurface },
  emptyBox: { marginHorizontal: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderStyle: "dashed", borderColor: c.borderStrong, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  emptyText: { fontFamily: fonts.body, color: c.muted, fontSize: 14 },
  emptyCta: { fontFamily: fonts.display, color: c.brandPrimary, fontSize: 14, letterSpacing: 1 },
}));
