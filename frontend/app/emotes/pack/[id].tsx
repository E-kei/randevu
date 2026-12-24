import React, { useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@/src/components/Icon";

import { api, downloadFile } from "@/src/api";
import { EmotePack, emoteSrc, packPrice } from "@/src/emotes";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Avatar, Button, StackHeader } from "@/src/components/ui";

export default function PackDetail() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [busy, setBusy] = useState(false);
  const [dl, setDl] = useState<string | null>(null);
  const download = async (key: string, path: string, filename: string) => {
    setDl(key);
    try {
      await downloadFile(path, filename);
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
    setDl(null);
  };
  const q = useQuery({ queryKey: ["emote-pack", id], queryFn: () => api<EmotePack>(`/emotes/packs/${id}`) });
  const p = q.data;

  const buy = async () => {
    if (!p) return;
    setBusy(true);
    try {
      if (p.pricing_type === "free" || p.price_cents === 0) {
        await api(`/emotes/packs/${p.id}/claim`, { method: "POST" });
        toast("Pack added to your emotes", { type: "success" });
        await q.refetch();
        qc.invalidateQueries({ queryKey: ["emote-library"] });
        setBusy(false);
      } else {
        const r = await api<{ checkout_url: string }>(`/emotes/packs/${p.id}/checkout`, { method: "POST", body: { origin_url: window.location.origin } });
        window.location.href = r.checkout_url;
      }
    } catch (e: any) {
      toast(e.message, { type: "error" });
      setBusy(false);
    }
  };

  if (q.isLoading) return <View style={styles.root}><StackHeader title="Emote pack" /><ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xxl }} /></View>;
  if (!p) return <View style={styles.root}><StackHeader title="Emote pack" /><Text style={styles.text} testID="pack-not-found">This pack isn't available.</Text></View>;

  return (
    <View style={styles.root}>
      <StackHeader title="Emote pack" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl }}>
        <View style={styles.hero}>
          <View style={styles.cover}>
            {p.cover_url ? <Image source={{ uri: emoteSrc(p.cover_url) }} style={{ width: 96, height: 96 }} resizeMode="contain" /> : <Ionicons name="happy-outline" size={48} color={colors.muted} />}
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.name} testID="pack-name">{p.name}</Text>
            <Pressable testID="pack-creator-link" onPress={() => router.push(`/storefront/${p.creator.id}` as any)} style={styles.creator}>
              <Avatar name={p.creator.username} color={p.creator.avatar_color} photo={p.creator.avatar_path} size={24} />
              <Text style={styles.by}>by @{p.creator.username}</Text>
            </Pressable>
            <Text style={styles.meta}>{p.emote_count} emotes · {p.category}{p.available_until ? ` · Limited until ${p.available_until}` : ""}</Text>
          </View>
        </View>
        {p.description ? <Text style={styles.text}>{p.description}</Text> : null}
        {p.owned ? (
          <View style={styles.owned} testID="pack-owned"><Ionicons name="checkmark-circle" size={18} color={colors.brandPrimary} /><Text style={styles.ownedText}>You own this pack. Use the smiley button in any text box, or download the files to use anywhere.</Text></View>
        ) : null}
        {p.owned ? (
          <Button testID="pack-download-zip" icon="download-outline" variant="secondary" label="Download whole pack (.zip)" loading={dl === "zip"} onPress={() => download("zip", `/emotes/packs/${p.id}/download`, `${p.name.replace(/[^A-Za-z0-9]+/g, "-")}.zip`)} />
        ) : p.on_sale ? (
          <Button testID="pack-buy-button" label={p.pricing_type === "free" || p.price_cents === 0 ? "Get it free" : `Unlock for ${packPrice(p)}`} loading={busy} onPress={buy} />
        ) : (
          <Text style={styles.meta} testID="pack-not-on-sale">This pack isn't on sale right now.</Text>
        )}
        <Text style={styles.label}>EMOTES</Text>
        <View style={styles.grid}>
          {(p.emotes ?? []).map((e) => (
            <View key={e.id} style={styles.tile} testID={`pack-emote-${e.shortcode}`}>
              {e.url ? <Image source={{ uri: emoteSrc(e.url) }} style={[{ width: 56, height: 56 }, e.locked && { opacity: 0.4 }]} resizeMode="contain" /> : <Ionicons name="lock-closed" size={26} color={colors.muted} />}
              <Text style={styles.code} numberOfLines={1}>:{e.shortcode}:</Text>
              {e.animated ? <Text style={styles.gif}>GIF</Text> : null}
              {p.owned ? (
                <Pressable testID={`pack-emote-download-${e.shortcode}`} accessibilityLabel={`Download ${e.shortcode}`} hitSlop={6} style={styles.dl} disabled={!!dl}
                  onPress={() => download(e.id, `/emotes/${e.id}/download`, `${e.shortcode}${e.animated ? ".gif" : ".png"}`)}>
                  {dl === e.id ? <ActivityIndicator size="small" color={colors.brandPrimary} /> : <Ionicons name="download-outline" size={16} color={colors.brandPrimary} />}
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
        {!p.owned ? <Text style={styles.meta}>Locked emotes unlock permanently after purchase.</Text> : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  hero: { flexDirection: "row", gap: spacing.lg, alignItems: "center" },
  cover: { width: 128, height: 128, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface },
  creator: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  by: { fontFamily: fonts.bodyMedium, fontSize: 14, color: c.brandPrimary },
  meta: { fontFamily: fonts.body, fontSize: 13, color: c.muted },
  text: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.onSurfaceSecondary, padding: spacing.sm },
  owned: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceSecondary },
  ownedText: { fontFamily: fonts.body, color: c.onSurface, flex: 1 },
  label: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 2, color: c.muted, marginTop: spacing.md },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  tile: { width: 96, height: 104, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, alignItems: "center", justifyContent: "center", gap: 4 },
  code: { fontFamily: fonts.body, fontSize: 11, color: c.muted, maxWidth: 88 },
  dl: { position: "absolute", top: 4, left: 6 },
  gif: { position: "absolute", top: 4, right: 6, fontFamily: fonts.display, fontSize: 10, color: c.brandPrimary },
}));
