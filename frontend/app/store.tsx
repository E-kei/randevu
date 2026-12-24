import React, { useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@/src/components/Icon";

import { api, StoreBadge } from "@/src/api";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Button, StackHeader } from "@/src/components/ui";

const price = (cents: number) => `$${(cents / 100).toFixed(2)}`;

function BadgeCard({ b }: { b: StoreBadge }) {
  const styles = useStyles();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const buy = async () => {
    setBusy(true);
    try {
      const r = await api<{ checkout_url: string }>(`/store/badges/${b.id}/checkout`, { method: "POST", body: { lookup_key: b.lookup_key, origin_url: window.location.origin } });
      window.location.href = r.checkout_url;
    } catch (e: any) {
      toast(e.message, { type: "error" });
      setBusy(false);
    }
  };
  return (
    <View style={[styles.card, { borderColor: `${b.color}66` }]} testID={`store-badge-${b.id}`}>
      <View style={[styles.icon, { backgroundColor: `${b.color}22`, borderColor: b.color }]}>
        <Ionicons name={b.icon as any} size={34} color={b.color} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[styles.name, { color: b.color }]}>{b.label.toUpperCase()}</Text>
        <Text style={styles.sub}>Exclusive badge shown beside your name on posts, comments and squads.</Text>
        <Text style={styles.price} testID={`store-price-${b.id}`}>{price(b.price)}</Text>
      </View>
      <View style={{ width: 120 }}>
        {b.owned ? (
          <Button testID={`store-owned-${b.id}`} small variant="ghost" icon="checkmark-circle" label="Owned" disabled onPress={() => {}} />
        ) : (
          <Button testID={`store-buy-${b.id}`} small label="Buy" loading={busy} onPress={buy} />
        )}
      </View>
    </View>
  );
}

export default function Store() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const q = useQuery({ queryKey: ["store-badges"], queryFn: () => api<StoreBadge[]>("/store/badges") });
  return (
    <View style={styles.root}>
      <StackHeader title="Pro Badge Store" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}>
        <Text style={styles.kicker}>FLEX ON THE LOBBY</Text>
        <Text style={styles.lead}>One-time purchase. Owned badges appear in Edit profile, where you pick the one to show beside your name.</Text>
        {q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
        {q.isError ? <Text style={styles.sub} testID="store-error">Couldn't load the store. Pull to refresh.</Text> : null}
        {(q.data ?? []).map((b) => <BadgeCard key={b.id} b={b} />)}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  kicker: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 2, color: c.brandPrimary },
  lead: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.onSurfaceSecondary, marginBottom: spacing.sm },
  card: { flexDirection: "row", alignItems: "center", gap: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, backgroundColor: c.surfaceSecondary },
  icon: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.display, fontSize: 20, letterSpacing: 1 },
  sub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: c.muted },
  price: { fontFamily: fonts.display, fontSize: 18, color: c.onSurface },
}));
