import React, { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@/src/components/Icon";

import { api, User } from "@/src/api";
import { reportPurchaseOnce } from "@/src/googleAds";
import { useAuth } from "@/src/auth";
import { getBadge } from "@/src/badges";
import { fonts, makeStyles, spacing, useTheme } from "@/src/theme";
import { Button, StackHeader } from "@/src/components/ui";

type State = "checking" | "paid" | "pending" | "failed" | "expired";

export default function PaymentSuccess() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const { user, setUser } = useAuth();
  const { session_id } = useLocalSearchParams<{ session_id?: string }>();
  const [state, setState] = useState<State>("checking");
  const [badgeId, setBadgeId] = useState<string | null>(null);

  useEffect(() => {
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const d = await api<{ payment_status: string; lookup_key: string; amount_cents: number; currency: string }>(`/payments/status/${session_id}`);
        setBadgeId(d.lookup_key ?? null);
        if (d.payment_status === "paid") {
          reportPurchaseOnce(session_id!, d.amount_cents, d.currency);
          return setState("paid");
        }
        if (d.payment_status === "failed" || d.payment_status === "expired") return setState(d.payment_status);
      } catch (e: any) {
        if (e?.status === 404) return setState("failed");
        // temporary network/server error: keep checking instead of claiming nothing was charged
      }
      if (++tries < 10) timer = setTimeout(poll, 2000);
      else setState("pending");
    };
    if (session_id) poll();
    else setState("failed");
    return () => clearTimeout(timer);
  }, [session_id]);

  useEffect(() => {
    if (state !== "paid" || !user) return;
    api<User>("/auth/me").then((u) => setUser(u)).catch(() => {});
    qc.invalidateQueries({ queryKey: ["store-badges"] });
    qc.invalidateQueries({ queryKey: ["emote-library"] });
    qc.invalidateQueries({ queryKey: ["emote-pack"] });
    qc.invalidateQueries({ queryKey: ["user"] });
    qc.invalidateQueries({ queryKey: ["listing"] });
    qc.invalidateQueries({ queryKey: ["my-orders"] });
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const packId = badgeId?.startsWith("emote_pack:") ? badgeId.slice("emote_pack:".length) : null;
  const listingId = badgeId?.startsWith("listing:") ? badgeId.slice("listing:".length) : null;
  const b = packId || listingId ? null : getBadge(badgeId?.replace(/^badge_/, "") ?? null);
  return (
    <View style={styles.root}>
      <StackHeader title="Payment" />
      <View style={styles.body} testID={`payment-state-${state}`}>
        {state === "checking" ? (
          <>
            <ActivityIndicator color={colors.brandPrimary} size="large" />
            <Text style={styles.text}>Confirming your payment…</Text>
          </>
        ) : state === "paid" ? (
          <>
            <Ionicons name={(b?.icon ?? "checkmark-circle") as any} size={64} color={b?.color ?? colors.brandPrimary} />
            <Text style={styles.title} testID="payment-success-title">{packId ? "Emote pack unlocked!" : listingId ? "Order confirmed!" : b ? `${b.label} unlocked!` : "Payment complete"}</Text>
            <Text style={styles.text}>{packId ? "It's yours forever. Tap the smiley in any post, comment or chat to use it." : listingId ? "Thanks for supporting a Randevu creator. Your download, booking details or shipping info are on the listing page." : "Your monthly subscription is active and you're ad-free. Pick it in Edit profile to show it beside your name."}</Text>
            {listingId ? (
              <Button testID="payment-open-listing" label="Go to my purchase" onPress={() => router.replace(`/listing/${listingId}` as any)} />
            ) : packId ? (
              <Button testID="payment-open-pack" label="See my emotes" onPress={() => router.replace(`/emotes/pack/${packId}` as any)} />
            ) : (
              <Button testID="payment-edit-profile" label="Show it off" onPress={() => router.replace("/edit-profile")} />
            )}
          </>
        ) : state === "pending" ? (
          <Text style={styles.text} testID="payment-pending">Your payment is still processing. Refresh this page in a minute.</Text>
        ) : (
          <>
            <Text style={styles.title}>Payment not completed</Text>
            <Text style={styles.text}>Nothing was charged. You can try again from the store.</Text>
            <Button testID="payment-back-store" label="Back to store" onPress={() => router.replace("/store")} />
          </>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  body: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.xl },
  title: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface, textAlign: "center" },
  text: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.onSurfaceSecondary, textAlign: "center" },
}));
