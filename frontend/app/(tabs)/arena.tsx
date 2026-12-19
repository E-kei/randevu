import React, { useState } from "react";
import { ActivityIndicator, FlatList, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as WebBrowser from "expo-web-browser";
import Animated, { FadeInRight } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, NewsItem } from "@/src/api";
import { usesNativeTabs } from "@/src/navigation";
import { fonts, images, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { sz } from "@/src/scale";
import { FeedList } from "@/src/components/FeedList";
import { ago } from "@/src/components/PostCard";
import { PressableScale } from "@/src/components/PressableScale";
import { Fab, ScreenHeader, Segmented } from "@/src/components/ui";

function Headlines({ topic }: { topic: "news" | "esports" }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const q = useQuery({ queryKey: ["external-news", topic], queryFn: () => api<NewsItem[]>(`/external-news?topic=${topic}`), staleTime: 5 * 60 * 1000 });
  return (
    <View>
      <Text style={styles.section}>{topic === "esports" ? "LIVE FROM THE SCENE" : "TOP HEADLINES"}</Text>
      {q.isLoading ? (
        <ActivityIndicator color={colors.brandPrimary} style={{ height: sz(220) }} />
      ) : (
        <FlatList
          testID={`headlines-${topic}`}
          horizontal
          showsHorizontalScrollIndicator={false}
          data={q.data ?? []}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md }}
          ListEmptyComponent={<Text style={styles.muted}>Headlines are offline right now.</Text>}
          renderItem={({ item, index }) => (
            <Animated.View entering={FadeInRight.delay(Math.min(index, 5) * 80).springify().damping(18)}>
              <PressableScale testID={`headline-card-${index}`} scaleTo={0.97} onPress={() => WebBrowser.openBrowserAsync(item.link)} style={styles.headline}>
                <Image source={{ uri: item.image ?? (topic === "esports" ? images.esportsHero : images.retroCover) }} style={styles.fill} contentFit="cover" transition={300} />
                <LinearGradient colors={[colors.scrimClear, colors.scrim]} style={styles.fill} />
                <View style={styles.headlineBody}>
                  <Text style={styles.source}>
                    {item.source} · {ago(item.published_at)}
                  </Text>
                  <Text style={styles.headlineTitle} numberOfLines={3}>
                    {item.title}
                  </Text>
                </View>
              </PressableScale>
            </Animated.View>
          )}
        />
      )}
      <Text style={[styles.section, { marginTop: spacing.xl }]}>FROM THE COMMUNITY</Text>
    </View>
  );
}

export default function Arena() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const router = useRouter();
  const [topic, setTopic] = useState<"esports" | "news">("esports");

  return (
    <View style={styles.root}>
      <View style={styles.sticky}>
        <ScreenHeader kicker="ESPORTS & NEWS" title="Arena" />
        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.md }}>
          <Segmented
            testID="arena-toggle"
            value={topic}
            onChange={(k) => setTopic(k as any)}
            options={[
              { key: "esports", label: "Esports" },
              { key: "news", label: "Gaming News" },
            ]}
          />
        </View>
      </View>
      <FeedList
        key={topic}
        testID="arena-list"
        params={{ category: topic }}
        header={<Headlines topic={topic} />}
        bottomPad={bottomChrome + 96}
        empty={{
          icon: topic === "esports" ? "trophy" : "newspaper",
          title: topic === "esports" ? "No community takes yet" : "No community news yet",
          text: "Spotted something big? Share it with the lobby.",
        }}
      />
      <Fab testID="arena-post-fab" icon="megaphone" label="Share" bottom={bottomChrome + spacing.lg} onPress={() => router.push({ pathname: "/compose", params: { category: topic } })} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  sticky: { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider },
  section: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 2, color: c.brandPrimary, paddingHorizontal: spacing.lg, marginTop: spacing.lg, marginBottom: spacing.md },
  muted: { color: c.muted, fontFamily: fonts.body },
  headline: { width: 260, height: 220, borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  headlineBody: { position: "absolute", left: spacing.md, right: spacing.md, bottom: spacing.md, gap: 4 },
  source: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1.2, color: c.brandPrimary },
  headlineTitle: { fontFamily: fonts.display, fontSize: 19, lineHeight: 22, color: c.onSurface },
}));
