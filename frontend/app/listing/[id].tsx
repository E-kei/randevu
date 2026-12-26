import React, { useState } from "react";
import { ActivityIndicator, Linking, ScrollView, Text, View } from "react-native";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@/src/components/Icon";
import { api, downloadFile, mediaUrl, requireLogin } from "@/src/api";
import { useAuth } from "@/src/auth";
import { KIND_META, Listing, money, Order } from "@/src/creatorHub";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Avatar, Button, StackHeader } from "@/src/components/ui";
import { PressableScale } from "@/src/components/PressableScale";

export default function ListingPage() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const { id, checkout } = useLocalSearchParams<{ id: string; checkout?: string }>();
  const [img, setImg] = useState(0);
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["listing", id, user?.id ?? ""], queryFn: () => api<Listing>(`/creator-listings/${id}`) });
  const orders = useQuery({ queryKey: ["my-orders"], queryFn: () => api<Order[]>("/creator-orders/mine"), enabled: !!user && !!q.data?.purchased });
  const l = q.data;
  const mine = l && user?.id === l.creator_id;
  const order = orders.data?.find((o) => o.listing_id === id);

  const buy = async () => {
    if (!l) return;
    if (l.checkout === "external") return Linking.openURL(l.external_url);
    if (!requireLogin()) return;
    setBusy(true);
    try {
      const r = await api<{ checkout_url: string }>(`/creator-listings/${l.id}/checkout`, { method: "POST", body: { origin_url: window.location.origin, expected_price_cents: l.price_cents } });
      window.location.href = r.checkout_url;
    } catch (e: any) {
      toast(e.message, { type: "error" });
      q.refetch();
      setBusy(false);
    }
  };
  const message = async () => {
    if (!l || !requireLogin()) return;
    try {
      const t = await api<{ id: string }>("/dms/start", { method: "POST", body: { user_id: l.creator_id } });
      router.push(`/dm/${t.id}` as any);
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
  };

  if (q.isLoading) return <View style={[styles.root, { justifyContent: "center" }]}><ActivityIndicator color={colors.brandPrimary} /></View>;
  if (!l) {
    return (
      <View style={styles.root}>
        <StackHeader title="Listing" />
        <Text style={[styles.desc, { padding: spacing.xl }]} testID="listing-not-found">This listing isn't available anymore.</Text>
      </View>
    );
  }
  const k = KIND_META[l.kind];
  const canBuy = !l.sold_out && l.availability === "available" && !mine && !(l.kind === "digital" && l.purchased);
  return (
    <View style={styles.root}>
      <StackHeader title={k.label} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl, maxWidth: 760, width: "100%", alignSelf: "center" }}>
        <View style={styles.hero}>
          {l.images.length ? (
            <Image source={{ uri: mediaUrl(l.images[img]) }} style={{ width: "100%", height: "100%" }} contentFit="cover" testID="listing-image" />
          ) : (
            <Ionicons name={k.icon as any} size={72} color={colors.brandPrimary} />
          )}
        </View>
        {l.images.length > 1 ? (
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            {l.images.map((p, i) => (
              <PressableScale key={p} testID={`listing-thumb-${i}`} onPress={() => setImg(i)} style={[styles.thumb, i === img && { borderColor: colors.brandPrimary }]}>
                <Image source={{ uri: mediaUrl(p) }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
              </PressableScale>
            ))}
          </View>
        ) : null}
        {checkout === "cancelled" ? <Text style={styles.meta} testID="listing-checkout-cancelled">Checkout cancelled. You weren't charged.</Text> : null}
        <Text style={styles.title} testID="listing-title">{l.title}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, flexWrap: "wrap" }}>
          <Text style={styles.price} testID="listing-price">{money(l.price_cents)}</Text>
          <Text style={styles.meta} testID="listing-availability">
            {l.sold_out ? "Sold out" : l.availability === "hidden" ? "Hidden from your shop" : l.stock != null ? `${l.stock} left` : "Available"}
          </Text>
        </View>
        {l.creator ? (
          <PressableScale testID="listing-creator" onPress={() => router.push(`/user/${l.creator_id}`)} style={styles.creator}>
            <Avatar name={l.creator.username} color={l.creator.avatar_color} photo={l.creator.avatar_path} size={36} />
            <Text style={styles.meta}>by @{l.creator.username}</Text>
          </PressableScale>
        ) : null}
        {l.description ? <Text style={styles.desc}>{l.description}</Text> : null}

        {l.purchased ? (
          <View style={styles.owned} testID="listing-purchased">
            <Ionicons name="checkmark-circle" size={20} color={colors.success} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.ownedTitle}>You bought this</Text>
              {l.delivery_note ? <Text style={styles.desc}>{l.delivery_note}</Text> : null}
              {l.kind === "service" ? <Text style={styles.desc}>Message the creator to set it up.</Text> : null}
              {l.kind === "physical" ? <Text style={styles.desc}>The creator ships it to the address you gave at checkout.</Text> : null}
            </View>
          </View>
        ) : null}
        {order?.has_file ? (
          <Button testID="listing-download-button" icon="download-outline" label="Download file" onPress={() => downloadFile(`/creator-orders/${order.id}/download`, l.title).catch((e) => toast(e.message, { type: "error" }))} />
        ) : null}
        {mine ? (
          <Button testID="listing-edit-button" icon="create-outline" variant="secondary" label="Edit listing" onPress={() => router.push(`/creator-hub/listing/${l.id}` as any)} />
        ) : canBuy ? (
          <Button testID="listing-buy-button" icon={l.checkout === "external" ? "open-outline" : "card"} loading={busy}
            label={l.checkout === "external" ? "Buy on creator's shop" : l.kind === "service" ? `Book for ${money(l.price_cents)}` : `Buy for ${money(l.price_cents)}`} onPress={buy} />
        ) : null}
        {!mine ? <Button testID="listing-message-button" variant="ghost" icon="mail-outline" label="Message creator" onPress={message} /> : null}
        {l.checkout === "external" ? <Text style={styles.meta}>This purchase happens on the creator's own site, not on Randevu.</Text> : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  hero: { height: 320, borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.surfaceSecondary, alignItems: "center", justifyContent: "center" },
  thumb: { width: 64, height: 64, borderRadius: radius.md, overflow: "hidden", borderWidth: 2, borderColor: "transparent" },
  title: { fontFamily: fonts.display, fontSize: 30, color: c.onSurface },
  price: { fontFamily: fonts.display, fontSize: 26, color: c.brandPrimary },
  meta: { fontFamily: fonts.bodyMedium, fontSize: 14, color: c.muted },
  desc: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.onSurfaceSecondary },
  creator: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  owned: { flexDirection: "row", gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceSecondary },
  ownedTitle: { fontFamily: fonts.bodySemi, fontSize: 15, color: c.onSurface },
}));
