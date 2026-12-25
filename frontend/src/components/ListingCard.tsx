import React from "react";
import { Text, View } from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Ionicons } from "@/src/components/Icon";
import { PressableScale } from "@/src/components/PressableScale";
import { mediaUrl } from "@/src/api";
import { KIND_META, Listing, money } from "@/src/creatorHub";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

export function ListingCard({ l, accent, wide = false }: { l: Listing; accent?: string; wide?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const k = KIND_META[l.kind];
  return (
    <PressableScale testID={`listing-card-${l.id}`} onPress={() => router.push(`/listing/${l.id}` as any)} style={[styles.card, wide ? { width: "100%" } : null]}>
      <View style={styles.thumb}>
        {l.images[0] ? (
          <Image source={{ uri: mediaUrl(l.images[0]) }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
        ) : (
          <Ionicons name={k.icon as any} size={40} color={accent ?? colors.brandPrimary} />
        )}
        {l.sold_out ? <Text style={styles.soldOut}>SOLD OUT</Text> : null}
      </View>
      <View style={{ padding: spacing.md, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Ionicons name={k.icon as any} size={13} color={accent ?? colors.brandPrimary} />
          <Text style={[styles.kind, { color: accent ?? colors.brandPrimary }]}>{k.label.toUpperCase()}</Text>
          {l.checkout === "external" ? <Ionicons name="open-outline" size={12} color={colors.muted} /> : null}
        </View>
        <Text style={styles.title} numberOfLines={2}>{l.title}</Text>
        <Text style={styles.price} testID={`listing-card-price-${l.id}`}>{money(l.price_cents)}</Text>
      </View>
    </PressableScale>
  );
}

const useStyles = makeStyles((c) => ({
  card: { width: 220, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: c.surfaceTertiary },
  thumb: { height: 140, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  soldOut: { position: "absolute", top: 8, right: 8, backgroundColor: c.surface, color: c.muted, fontFamily: fonts.display, fontSize: 12, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
  kind: { fontFamily: fonts.display, fontSize: 11, letterSpacing: 1 },
  title: { fontFamily: fonts.bodySemi, fontSize: 15, color: c.onSurface },
  price: { fontFamily: fonts.display, fontSize: 18, color: c.onSurface },
}));
