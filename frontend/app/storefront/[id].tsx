import React from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { api } from "@/src/api";
import { EmotePack } from "@/src/emotes";
import { fonts, makeStyles, spacing, useTheme } from "@/src/theme";
import { Avatar, EmptyState, StackHeader } from "@/src/components/ui";
import { PackCard } from "@/src/components/PackCard";

type Storefront = { creator: EmotePack["creator"]; tagline: string; packs: EmotePack[] };

export default function CreatorStorefront() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ["storefront", id], queryFn: () => api<Storefront>(`/creators/${id}/storefront`) });
  const d = q.data;
  return (
    <View style={styles.root}>
      <StackHeader title="Creator storefront" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl }}>
        {q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
        {q.isError ? <Text style={styles.tagline} testID="storefront-error">This creator's storefront isn't available.</Text> : null}
        {d ? (
          <>
            <View style={styles.head} testID="storefront-header">
              <Avatar name={d.creator.username} color={d.creator.avatar_color} photo={d.creator.avatar_path} size={72} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.name}>@{d.creator.username}</Text>
                <Text style={styles.tagline} testID="storefront-tagline">{d.tagline || "Emote creator on Randevu"}</Text>
              </View>
            </View>
            {!d.packs.length ? <EmptyState icon="happy-outline" title="No packs yet" text="This creator hasn't published a pack yet." /> : null}
            <View style={styles.grid}>{d.packs.map((p) => <PackCard key={p.id} p={p} />)}</View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  name: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface },
  tagline: { fontFamily: fonts.body, fontSize: 15, color: c.onSurfaceSecondary },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
}));
