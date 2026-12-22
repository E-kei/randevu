import React, { useState } from "react";
import { ActivityIndicator, ScrollView, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { EMOTE_CATEGORIES, EmotePack } from "@/src/emotes";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { Button, Chip, EmptyState, StackHeader } from "@/src/components/ui";
import { PackCard } from "@/src/components/PackCard";

export default function EmoteMarketplace() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const packs = useQuery({
    queryKey: ["emote-packs", q, cat],
    queryFn: () => api<EmotePack[]>(`/emotes/packs?q=${encodeURIComponent(q)}&category=${encodeURIComponent(cat)}`),
  });
  const isCreator = user?.role === "admin" || (user as any)?.creator_status === "approved";
  return (
    <View style={styles.root}>
      <StackHeader title="Emotes" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl }}>
        <Text style={styles.kicker}>CREATOR EMOTE MARKETPLACE</Text>
        <Text style={styles.lead}>Unlock packs from your favourite creators and drop them in posts, comments, squad chats and DMs.</Text>
        <View style={styles.actions}>
          <Button testID="emotes-library-button" small variant="secondary" icon="albums-outline" label="My emotes" onPress={() => router.push("/emotes/library" as any)} />
          <Button testID="emotes-studio-button" small variant="ghost" icon="color-palette-outline" label={isCreator ? "Creator Studio" : "Become a creator"} onPress={() => router.push("/creator" as any)} />
        </View>
        <TextInput testID="emotes-search-input" value={q} onChangeText={setQ} placeholder="Search packs or shortcodes" placeholderTextColor={colors.muted} style={styles.search} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
          <Chip testID="emotes-cat-all" label="All" selected={!cat} onPress={() => setCat("")} />
          {EMOTE_CATEGORIES.map((c) => <Chip key={c} testID={`emotes-cat-${c}`} label={c} selected={cat === c} onPress={() => setCat(c)} />)}
        </ScrollView>
        {packs.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
        {packs.isError ? <Text style={styles.lead} testID="emotes-error">Couldn't load packs. Try again.</Text> : null}
        {packs.data && !packs.data.length ? <EmptyState icon="happy-outline" title="No packs yet" text="Check back soon, creators are cooking." testID="emotes-empty" /> : null}
        <View style={styles.grid} testID="emote-pack-grid">
          {(packs.data ?? []).map((p) => <PackCard key={p.id} p={p} />)}
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  kicker: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 2, color: c.brandPrimary },
  lead: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.onSurfaceSecondary },
  actions: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  search: { borderRadius: radius.md, backgroundColor: c.surfaceTertiary, paddingHorizontal: spacing.lg, paddingVertical: 12, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
}));
