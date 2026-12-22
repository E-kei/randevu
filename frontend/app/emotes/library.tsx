import React from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";

import { api } from "@/src/api";
import { emoteSrc, LibraryPack } from "@/src/emotes";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Button, EmptyState, StackHeader } from "@/src/components/ui";

export default function EmoteLibrary() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const q = useQuery({ queryKey: ["emote-library"], queryFn: () => api<LibraryPack[]>("/emotes/library") });
  return (
    <View style={styles.root}>
      <StackHeader title="My emotes" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl }}>
        {q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
        {q.data && !q.data.length ? (
          <EmptyState icon="albums-outline" title="No emotes yet" text="Unlock packs in the marketplace and they'll live here forever."
            action={<Button testID="library-browse" small label="Browse packs" onPress={() => router.push("/emotes" as any)} />} testID="library-empty" />
        ) : null}
        {(q.data ?? []).map((p) => (
          <View key={p.id} style={{ gap: spacing.sm }} testID={`library-pack-${p.id}`}>
            <Pressable onPress={() => router.push(`/emotes/pack/${p.id}` as any)}><Text style={styles.name}>{p.name}</Text></Pressable>
            <View style={styles.grid}>
              {p.emotes.map((e) => (
                <Pressable key={e.id} testID={`library-emote-${e.shortcode}`} style={styles.tile}
                  onPress={async () => { await Clipboard.setStringAsync(`:${e.shortcode}:`); toast(`Copied :${e.shortcode}:`, { type: "success" }); }}>
                  {e.url ? <Image source={{ uri: emoteSrc(e.url) }} style={{ width: 48, height: 48 }} resizeMode="contain" /> : null}
                  <Text style={styles.code} numberOfLines={1}>:{e.shortcode}:</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  name: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  tile: { width: 84, height: 90, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, alignItems: "center", justifyContent: "center", gap: 4 },
  code: { fontFamily: fonts.body, fontSize: 10, color: c.muted, maxWidth: 78 },
}));
