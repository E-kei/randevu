import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@/src/components/Icon";

import { api, StoreBadge } from "@/src/api";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Button, StackHeader } from "@/src/components/ui";

const price = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");

function BadgeCard({ b }: { b: StoreBadge }) {
  const styles = useStyles();
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const sub = b.subscription;
  const toggleCancel = async () => {
    setBusy(true);
    try {
      await api(`/store/badges/${b.id}/cancel`, { method: "POST", body: { resume: !!sub?.cancel_at_period_end } });
      toast(sub?.cancel_at_period_end ? "Subscription resumed" : `Cancelled. Your badge stays until ${day(sub?.renews_at)}.`, { type: "success" });
      await qc.invalidateQueries({ queryKey: ["store-badges"] });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
    setBusy(false);
  };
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
        <Text style={styles.price} testID={`store-price-${b.id}`}>{price(b.price)}<Text style={styles.sub}> / month</Text></Text>
        {sub ? (
          <Text style={styles.sub} testID={`store-sub-status-${b.id}`}>
            {sub.cancel_at_period_end ? `Cancelled · badge and ad-free end ${day(sub.renews_at)}` : sub.status === "past_due" ? "Payment failed · update your card to keep it" : `Active · renews ${day(sub.renews_at)}`}
          </Text>
        ) : b.permanent ? <Text style={styles.sub} testID={`store-permanent-${b.id}`}>Bought before subscriptions · yours forever</Text> : null}
      </View>
      <View style={{ width: 120 }}>
        {sub ? (
          <Button testID={`store-cancel-${b.id}`} small variant={sub.cancel_at_period_end ? "secondary" : "ghost"} label={sub.cancel_at_period_end ? "Resume" : "Cancel"} loading={busy} onPress={toggleCancel} />
        ) : b.owned ? (
          <Button testID={`store-owned-${b.id}`} small variant="ghost" icon="checkmark-circle" label="Owned" disabled onPress={() => {}} />
        ) : (
          <Button testID={`store-buy-${b.id}`} small label="Subscribe" loading={busy} onPress={buy} />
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
        <Text style={styles.lead}>Monthly subscription, cancel anytime. Subscribers browse ad-free. Your badge shows beside your name while you subscribe; pick it in Edit profile.</Text>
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
