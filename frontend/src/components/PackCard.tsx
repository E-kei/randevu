import React from "react";
import { Image, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@/src/components/Icon";

import { EmotePack, emoteSrc, packPrice } from "@/src/emotes";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

export function PackCard({ p, href }: { p: EmotePack; href?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <Pressable testID={`pack-card-${p.id}`} onPress={() => router.push((href ?? `/emotes/pack/${p.id}`) as any)} style={({ hovered }: any) => [styles.card, hovered && styles.hover]}>
      <View style={styles.cover}>
        {p.cover_url ? <Image source={{ uri: emoteSrc(p.cover_url) }} style={styles.coverImg} resizeMode="contain" /> : <Ionicons name="happy-outline" size={36} color={colors.muted} />}
      </View>
      <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
      <Text style={styles.by} numberOfLines={1} testID={`pack-creator-${p.id}`}>by @{p.creator.username}</Text>
      <View style={styles.row}>
        <Text style={styles.meta}>{p.emote_count} emotes · {p.category}</Text>
        <Text style={[styles.price, p.owned && { color: colors.success ?? colors.brandPrimary }]} testID={`pack-price-${p.id}`}>
          {p.owned ? "Owned" : packPrice(p)}
        </Text>
      </View>
      {p.status !== "published" ? <Text style={styles.status}>{p.status.toUpperCase()}</Text> : null}
      {p.available_until ? <Text style={styles.limited}>Limited · until {p.available_until}</Text> : null}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  card: { width: 200, padding: spacing.md, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, gap: 4 },
  hover: { borderColor: c.brandPrimary },
  cover: { height: 110, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center", marginBottom: spacing.sm },
  coverImg: { width: 84, height: 84 },
  name: { fontFamily: fonts.display, fontSize: 18, color: c.onSurface },
  by: { fontFamily: fonts.body, fontSize: 13, color: c.onSurfaceSecondary },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  meta: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
  price: { fontFamily: fonts.display, fontSize: 16, color: c.brandPrimary },
  status: { fontFamily: fonts.display, fontSize: 11, letterSpacing: 1, color: c.warning ?? c.muted },
  limited: { fontFamily: fonts.body, fontSize: 11, color: c.error },
}));
