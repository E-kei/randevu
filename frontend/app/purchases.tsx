import React from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@/src/components/Icon";
import { api, downloadFile } from "@/src/api";
import { useAuth } from "@/src/auth";
import { KIND_META, money, Order } from "@/src/creatorHub";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Avatar, Button, EmptyState, StackHeader } from "@/src/components/ui";

type FullOrder = Order & { delivery_note?: string; shipping?: { name?: string; address?: Record<string, string> } | null };

// Everything a player bought from creators. Downloads work even if the creator later hides or removes the listing.
export default function Purchases() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const { user, loading } = useAuth();
  const q = useQuery({ queryKey: ["my-orders"], queryFn: () => api<FullOrder[]>("/creator-orders/mine"), enabled: !!user });
  if (!loading && !user) return <Redirect href="/login" />;
  const message = async (creatorId: string) => {
    try {
      const t = await api<{ id: string }>("/dms/start", { method: "POST", body: { user_id: creatorId } });
      router.push(`/dm/${t.id}` as any);
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
  };
  return (
    <View style={styles.root}>
      <StackHeader title="My purchases" />
      <ScrollView contentContainerStyle={styles.page}>
        {q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
        {q.isError ? (
          <EmptyState testID="purchases-error" icon="cloud-offline" title="Couldn't load your purchases" text="Check your connection." action={<Button testID="purchases-retry" small label="Try again" onPress={() => q.refetch()} />} />
        ) : null}
        {q.data?.length === 0 ? <EmptyState testID="purchases-empty" icon="bag-handle" title="No purchases yet" text="Things you buy from creators show up here." /> : null}
        {q.data?.map((o) => (
          <View key={o.id} style={styles.card} testID={`purchase-${o.id}`}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
              <Ionicons name={KIND_META[o.kind].icon as any} size={22} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={2}>{o.title}</Text>
                <Text style={styles.meta}>{KIND_META[o.kind].label} · {money(o.amount_cents)} · {new Date(o.created_at).toLocaleDateString()}</Text>
              </View>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <Avatar name={o.creator.username} color={o.creator.avatar_color} photo={o.creator.avatar_path} size={28} />
              <Text style={styles.meta}>@{o.creator.username}</Text>
            </View>
            {o.delivery_note ? <Text style={styles.note}>{o.delivery_note}</Text> : null}
            {o.shipping?.address ? (
              <Text style={styles.meta} testID={`purchase-shipping-${o.id}`}>
                Shipping to {o.shipping.name}: {[o.shipping.address.line1, o.shipping.address.line2, o.shipping.address.city, o.shipping.address.state, o.shipping.address.postal_code, o.shipping.address.country].filter(Boolean).join(", ")}
              </Text>
            ) : null}
            <View style={{ flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" }}>
              {o.has_file ? (
                <Button testID={`purchase-download-${o.id}`} small icon="download-outline" label="Download"
                  onPress={() => downloadFile(`/creator-orders/${o.id}/download`, o.title).catch((e) => toast(e.message, { type: "error" }))} />
              ) : null}
              <Button testID={`purchase-message-${o.id}`} small variant="ghost" icon="mail-outline" label="Message creator" onPress={() => message(o.creator.id)} />
              <Button testID={`purchase-open-${o.id}`} small variant="ghost" icon="open-outline" label="Listing" onPress={() => router.push(`/listing/${o.listing_id}` as any)} />
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  page: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl, maxWidth: 760, width: "100%", alignSelf: "center" },
  card: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary },
  title: { fontFamily: fonts.bodySemi, fontSize: 16, color: c.onSurface },
  meta: { fontFamily: fonts.body, fontSize: 13, color: c.muted },
  note: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.onSurfaceSecondary },
}));
