import React, { useState } from "react";
import { ScrollView, Text, View, ActivityIndicator } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { api, User } from "@/src/api";
import { Hub, KIND_META, ListingKind } from "@/src/creatorHub";
import { fonts, makeStyles, spacing, useTheme } from "@/src/theme";
import { Avatar, Chip, ChipRow, EmptyState, StackHeader } from "@/src/components/ui";
import { ListingCard } from "@/src/components/ListingCard";

export default function CreatorShop() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [kind, setKind] = useState<ListingKind | "all">("all");
  const hub = useQuery({ queryKey: ["creator-hub", id], queryFn: () => api<Hub>(`/creators/${id}/hub`) });
  const u = useQuery({ queryKey: ["user", id], queryFn: () => api<User>(`/users/${id}`) });
  const listings = (hub.data?.listings ?? []).filter((l) => kind === "all" || l.kind === kind);
  const accent = hub.data?.profile?.accent_color;
  return (
    <View style={styles.root}>
      <StackHeader title="Creator shop" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl }}>
        {hub.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
        {u.data ? (
          <View style={styles.head} testID="shop-header">
            <Avatar name={u.data.username} color={u.data.avatar_color} photo={u.data.avatar_path} size={64} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.name}>@{u.data.username}</Text>
              {hub.data?.profile?.headline ? <Text style={styles.sub}>{hub.data.profile.headline}</Text> : null}
            </View>
          </View>
        ) : null}
        {hub.data && !hub.data.is_creator ? <EmptyState testID="shop-not-creator" icon="storefront" title="No shop here" text="This player doesn't run a creator shop." /> : null}
        {hub.data?.is_creator ? (
          <>
            <ChipRow testID="shop-filter">
              <Chip testID="shop-filter-all" label="All" selected={kind === "all"} onPress={() => setKind("all")} />
              {(Object.keys(KIND_META) as ListingKind[]).map((k) => (
                <Chip key={k} testID={`shop-filter-${k}`} icon={KIND_META[k].icon} label={KIND_META[k].label} selected={kind === k} onPress={() => setKind(k)} />
              ))}
            </ChipRow>
            {listings.length ? (
              <View style={styles.grid}>{listings.map((l) => <ListingCard key={l.id} l={l} accent={accent} />)}</View>
            ) : (
              <EmptyState testID="shop-empty" icon="pricetags" title="Nothing for sale yet" text="Check back soon." />
            )}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  name: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface },
  sub: { fontFamily: fonts.body, fontSize: 14, color: c.muted },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
}));
