import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { api } from "@/src/api";
import { EMOTE_CATEGORIES, EmotePack } from "@/src/emotes";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Button, Chip, StackHeader } from "@/src/components/ui";
import { PackCard } from "@/src/components/PackCard";

type Studio = {
  creator_status: "pending" | "approved" | "rejected" | null; tagline: string; packs: EmotePack[]; creator_share: number;
  earnings: { pending_cents: number; paid_cents: number; sales: number };
  recent_sales: { id: string; pack_id: string; gross_cents: number; creator_cents: number; status: string; created_at: string }[];
  payouts: { connected: boolean; payouts_enabled: boolean };
};
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

function Apply({ status, onDone }: { status: Studio["creator_status"]; onDone: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (status === "pending") return <Text style={styles.text} testID="studio-pending">Your creator application is waiting for approval. We'll let you know in Activity.</Text>;
  return (
    <View style={{ gap: spacing.md }} testID="studio-apply">
      <Text style={styles.text}>{status === "rejected" ? "Your last application wasn't approved. You can apply again." : "Sell your own emote packs and keep 85% of every sale. Tell us about your channel or art."}</Text>
      <TextInput testID="studio-apply-note" value={note} onChangeText={setNote} multiline maxLength={500} placeholder="Links to your channel, art or socials" placeholderTextColor={colors.muted} style={[styles.input, { minHeight: 90 }]} />
      <Button testID="studio-apply-submit" label="Apply to be a creator" loading={busy} onPress={async () => {
        setBusy(true);
        try { await api("/creator/apply", { method: "POST", body: { note } }); toast("Application sent", { type: "success" }); onDone(); }
        catch (e: any) { toast(e.message, { type: "error" }); } finally { setBusy(false); }
      }} />
    </View>
  );
}

function NewPack({ onCreated }: { onCreated: (id: string) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [name, setName] = useState("");
  const [cat, setCat] = useState("Hype");
  const [price, setPrice] = useState("2.99");
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try {
      const cents = Math.round(parseFloat(price || "0") * 100);
      const p = await api<EmotePack>("/creator/packs", { method: "POST", body: { name, category: cat, pricing_type: cents === 0 ? "free" : "one_time", price_cents: cents } });
      onCreated(p.id);
    } catch (e: any) { toast(e.message, { type: "error" }); } finally { setBusy(false); }
  };
  return (
    <View style={styles.box} testID="studio-new-pack">
      <Text style={styles.label}>NEW PACK</Text>
      <TextInput testID="studio-pack-name" value={name} onChangeText={setName} maxLength={40} placeholder="Pack name" placeholderTextColor={colors.muted} style={styles.input} />
      <View style={styles.chips}>{EMOTE_CATEGORIES.map((c) => <Chip key={c} testID={`studio-cat-${c}`} label={c} selected={cat === c} onPress={() => setCat(c)} />)}</View>
      <TextInput testID="studio-pack-price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="Price in USD (0 = free)" placeholderTextColor={colors.muted} style={styles.input} />
      <Button testID="studio-create-pack" label="Create pack" loading={busy} disabled={name.trim().length < 2} onPress={create} />
    </View>
  );
}

function Payouts({ s, refetch }: { s: Studio; refetch: () => void }) {
  const styles = useStyles();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <View style={styles.box} testID="studio-payouts">
      <Text style={styles.label}>EARNINGS · YOU KEEP {Math.round(s.creator_share * 100)}%</Text>
      <View style={styles.stats}>
        <View><Text style={styles.stat} testID="studio-pending-earnings">{usd(s.earnings.pending_cents)}</Text><Text style={styles.meta}>Waiting to pay out</Text></View>
        <View><Text style={styles.stat} testID="studio-paid-earnings">{usd(s.earnings.paid_cents)}</Text><Text style={styles.meta}>Paid to you</Text></View>
        <View><Text style={styles.stat} testID="studio-sales">{s.earnings.sales}</Text><Text style={styles.meta}>Sales</Text></View>
      </View>
      <Text style={styles.text} testID="studio-payout-status">
        {s.payouts.payouts_enabled ? "Automatic Stripe payouts are on. New sales are sent to your Stripe account." : s.payouts.connected ? "Finish your Stripe setup to receive payouts." : "Connect Stripe to get paid automatically. Earnings are saved until you do."}
      </Text>
      {!s.payouts.payouts_enabled ? (
        <Button testID="studio-connect-stripe" small label={s.payouts.connected ? "Continue Stripe setup" : "Set up payouts with Stripe"} loading={busy} onPress={async () => {
          setBusy(true);
          try { const r = await api<{ url: string }>("/creator/payouts/onboard", { method: "POST", body: { origin_url: window.location.origin } }); window.location.href = r.url; }
          catch (e: any) { toast(e.message, { type: "error" }); setBusy(false); }
        }} />
      ) : null}
      {s.recent_sales.length ? <Text style={styles.label}>RECENT SALES</Text> : null}
      {s.recent_sales.map((r) => (
        <Text key={r.id} style={styles.meta} testID={`studio-sale-${r.id}`}>{new Date(r.created_at).toLocaleDateString()} · {usd(r.gross_cents)} sale · you earn {usd(r.creator_cents)} · {r.status}</Text>
      ))}
      <Button testID="studio-refresh-payouts" small variant="ghost" label="Refresh payout status" onPress={async () => { try { await api("/creator/payouts/status"); } catch {} refetch(); }} />
    </View>
  );
}

export default function CreatorStudio() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{ payouts?: string }>();
  const q = useQuery({ queryKey: ["creator-me"], queryFn: () => api<Studio>("/creator/me") });
  const [tagline, setTagline] = useState("");
  useEffect(() => { if (q.data) setTagline(q.data.tagline); }, [q.data?.tagline]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (params.payouts) api("/creator/payouts/status").catch(() => {}).finally(() => q.refetch()); }, [params.payouts]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = q.data;
  return (
    <View style={styles.root}>
      <StackHeader title="Creator Studio" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl }}>
        {q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
        {s && s.creator_status !== "approved" ? <Apply status={s.creator_status} onDone={() => q.refetch()} /> : null}
        {s && s.creator_status === "approved" ? (
          <>
            <View style={styles.box}>
              <Text style={styles.label}>STOREFRONT</Text>
              <TextInput testID="studio-tagline" value={tagline} onChangeText={setTagline} maxLength={160} placeholder="A line that sells your packs" placeholderTextColor={colors.muted} style={styles.input} />
              <View style={styles.chips}>
                <Button testID="studio-save-tagline" small label="Save" onPress={async () => { try { await api("/creator/storefront", { method: "PUT", body: { tagline } }); toast("Storefront updated", { type: "success" }); } catch (e: any) { toast(e.message, { type: "error" }); } }} />
                <Button testID="studio-view-storefront" small variant="ghost" label="View my storefront" onPress={() => router.push(`/storefront/${s.packs[0]?.creator.id ?? ""}` as any)} disabled={!s.packs.length} />
              </View>
            </View>
            <Payouts s={s} refetch={() => q.refetch()} />
            <Text style={styles.label}>YOUR PACKS</Text>
            <View style={styles.grid}>{s.packs.map((p) => <PackCard key={p.id} p={p} href={`/creator/pack/${p.id}`} />)}</View>
            <NewPack onCreated={(id) => { q.refetch(); router.push(`/creator/pack/${id}` as any); }} />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  box: { gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border },
  label: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 2, color: c.brandPrimary },
  text: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.onSurfaceSecondary },
  meta: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
  input: { borderRadius: radius.md, backgroundColor: c.surfaceTertiary, paddingHorizontal: spacing.lg, paddingVertical: 12, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  stats: { flexDirection: "row", gap: spacing.xl, flexWrap: "wrap" },
  stat: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
}));
