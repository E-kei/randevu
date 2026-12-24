import React from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@/src/components/Icon";

import { NewsItem } from "@/src/api";
import { ago } from "@/src/components/PostCard";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

// A headline from outside news sources, shown between posts in the home feed.
export function NewsCard({ item, testID }: { item: NewsItem; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID={testID} onPress={() => Linking.openURL(item.link)} style={({ hovered }: any) => [styles.card, hovered && { borderColor: colors.brandPrimary }]}>
      <View style={{ flex: 1, gap: 6 }}>
        <View style={styles.row}>
          <Ionicons name="newspaper-outline" size={14} color={colors.brandPrimary} />
          <Text style={styles.kicker}>NEWS · {item.source}</Text>
          <Text style={styles.time}>{ago(item.published_at)}</Text>
        </View>
        <Text style={styles.title} numberOfLines={3}>{item.title}</Text>
        {item.summary ? <Text style={styles.summary} numberOfLines={2}>{item.summary}</Text> : null}
      </View>
      {item.image ? <Image source={{ uri: item.image }} style={styles.img} contentFit="cover" /> : null}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  card: { flexDirection: "row", gap: spacing.md, marginHorizontal: spacing.lg, marginVertical: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  kicker: { fontFamily: fonts.display, fontSize: 11, letterSpacing: 1.5, color: c.brandPrimary },
  time: { fontFamily: fonts.body, fontSize: 11, color: c.muted },
  title: { fontFamily: fonts.display, fontSize: 18, lineHeight: 22, color: c.onSurface },
  summary: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: c.onSurfaceSecondary },
  img: { width: 96, height: 96, borderRadius: radius.md },
}));
