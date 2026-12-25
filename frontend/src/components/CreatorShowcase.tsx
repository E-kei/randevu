import React from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@/src/components/Icon";
import { PressableScale } from "@/src/components/PressableScale";
import { api, mediaUrl } from "@/src/api";
import { Hub } from "@/src/creatorHub";
import { fonts, makeStyles, radius, spacing } from "@/src/theme";
import { Button } from "@/src/components/ui";
import { ListingCard } from "@/src/components/ListingCard";

// Creator section on a public profile: headline, about, links, projects, featured posts and shop preview.
export function CreatorShowcase({ userId, isMe }: { userId: string; isMe: boolean }) {
  const styles = useStyles();
  const router = useRouter();
  const q = useQuery({ queryKey: ["creator-hub", userId], queryFn: () => api<Hub>(`/creators/${userId}/hub`) });
  const d = q.data;
  if (!d?.is_creator || !d.profile) return null;
  const p = d.profile;
  const accent = p.accent_color;
  const listings = d.listings ?? [];

  const shop = listings.length > 0 || isMe ? (
    <View key="shop" style={{ gap: spacing.sm }}>
      <View style={styles.rowHead}>
        <Text style={[styles.kicker, { color: accent }]}>SHOP · {listings.length}</Text>
        <Button testID="profile-shop-button" small variant="ghost" icon="storefront" label="Visit shop" onPress={() => router.push(`/shop/${userId}` as any)} />
      </View>
      {listings.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.md }}>
          {listings.slice(0, 8).map((l) => <ListingCard key={l.id} l={l} accent={accent} />)}
        </ScrollView>
      ) : (
        <Text style={styles.muted}>Your shop is empty. Add your first listing from the Creator Hub.</Text>
      )}
    </View>
  ) : null;

  const projects = p.projects.length ? (
    <View key="projects" style={{ gap: spacing.sm }}>
      <Text style={[styles.kicker, { color: accent }]}>PROJECTS</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.md }}>
        {p.projects.map((pr, i) => (
          <PressableScale key={i} testID={`creator-project-${i}`} disabled={!pr.url} onPress={() => pr.url && Linking.openURL(pr.url)} style={styles.project}>
            {pr.image_path ? <Image source={{ uri: mediaUrl(pr.image_path) }} style={styles.projectImg} contentFit="cover" /> : null}
            <View style={{ padding: spacing.md, gap: 4 }}>
              <Text style={styles.projectTitle} numberOfLines={1}>{pr.title}</Text>
              {pr.description ? <Text style={styles.muted} numberOfLines={3}>{pr.description}</Text> : null}
            </View>
          </PressableScale>
        ))}
      </ScrollView>
    </View>
  ) : null;

  const featured = d.featured_posts?.length ? (
    <View key="featured" style={{ gap: spacing.sm }}>
      <Text style={[styles.kicker, { color: accent }]}>FEATURED</Text>
      {d.featured_posts.map((fp) => (
        <PressableScale key={fp.id} testID={`creator-featured-${fp.id}`} onPress={() => router.push(`/post/${fp.id}`)} style={styles.featured}>
          <Ionicons name="star" size={14} color={accent} />
          <Text style={styles.featuredText} numberOfLines={1}>{fp.title || fp.body}</Text>
          <Ionicons name="chevron-forward" size={16} color="#9CA3AF" />
        </PressableScale>
      ))}
    </View>
  ) : null;

  const order = p.layout === "shop" ? [shop, projects, featured] : p.layout === "classic" ? [shop] : [projects, featured, shop];
  return (
    <View testID="creator-showcase" style={[styles.wrap, { borderColor: accent }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" }}>
        <View style={[styles.pill, { backgroundColor: accent }]}>
          <Ionicons name="sparkles" size={12} color="#000" />
          <Text style={styles.pillText}>{(p.category || "Creator").toUpperCase()}</Text>
        </View>
        {isMe ? <Button testID="profile-creator-hub-button" small variant="ghost" icon="construct" label="Creator Hub" onPress={() => router.push("/creator-hub" as any)} /> : null}
      </View>
      {p.headline ? <Text style={styles.headline} testID="creator-headline">{p.headline}</Text> : null}
      {p.about && p.layout !== "classic" ? <Text style={styles.about}>{p.about}</Text> : null}
      {p.links.length ? (
        <View style={styles.links}>
          {p.links.map((l, i) => (
            <PressableScale key={i} testID={`creator-link-${i}`} onPress={() => Linking.openURL(l.url)} style={styles.link}>
              <Ionicons name="link" size={13} color={accent} />
              <Text style={styles.linkText}>{l.label}</Text>
            </PressableScale>
          ))}
        </View>
      ) : null}
      {p.contributions && p.layout !== "classic" ? (
        <View style={{ gap: 4 }}>
          <Text style={[styles.kicker, { color: accent }]}>COMMUNITY</Text>
          <Text style={styles.about}>{p.contributions}</Text>
        </View>
      ) : null}
      {order}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { marginTop: spacing.lg, padding: spacing.lg, gap: spacing.md, borderRadius: radius.lg, borderWidth: 1, backgroundColor: c.surfaceSecondary },
  pill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  pillText: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1, color: "#000" },
  headline: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface },
  about: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: c.onSurfaceSecondary },
  muted: { fontFamily: fonts.body, fontSize: 13, color: c.muted },
  kicker: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1.5 },
  rowHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  links: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  link: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, height: 32, borderRadius: radius.pill, backgroundColor: c.surfaceTertiary },
  linkText: { fontFamily: fonts.bodySemi, fontSize: 13, color: c.onSurface },
  project: { width: 220, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, overflow: "hidden" },
  projectImg: { width: "100%", height: 110 },
  projectTitle: { fontFamily: fonts.bodySemi, fontSize: 14, color: c.onSurface },
  featured: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceTertiary },
  featuredText: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 14, color: c.onSurface },
}));
