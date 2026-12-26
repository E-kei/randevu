import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { Redirect, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@/src/components/Icon";
import { api, mediaUrl, Post } from "@/src/api";
import { useAuth } from "@/src/auth";
import { ACCENTS, HubProfile, HubProject, isCreator, KIND_META, LAYOUTS, Listing, money, Sales, usd } from "@/src/creatorHub";
import { pickAndUploadSquareImage } from "@/src/pickImage";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Button, Chip, ChipRow, EmptyState, Segmented, StackHeader } from "@/src/components/ui";
import { PressableScale } from "@/src/components/PressableScale";

type Me = { profile: HubProfile; listings: Listing[] };

export default function CreatorHubDashboard() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user, loading } = useAuth();
  const [tab, setTab] = useState("listings");
  const q = useQuery({ queryKey: ["creator-hub-me"], queryFn: () => api<Me>("/creator-hub/me"), enabled: isCreator(user) });
  if (!loading && !user) return <Redirect href="/login" />;
  if (!loading && !isCreator(user)) {
    return (
      <View style={styles.root}>
        <StackHeader title="Creator Hub" />
        <EmptyState testID="creator-hub-locked" icon="lock-closed" title="For Content Creators" text="The Creator Hub opens once an admin gives you the Content Creator badge." />
      </View>
    );
  }
  return (
    <View style={styles.root} testID="creator-hub">
      <StackHeader title="Creator Hub" />
      <View style={{ padding: spacing.lg, paddingBottom: 0 }}>
        <Segmented testID="creator-hub-tabs" value={tab} onChange={setTab} options={[{ key: "listings", label: "Listings" }, { key: "profile", label: "Profile" }, { key: "sales", label: "Sales" }]} />
      </View>
      {!q.data ? (
        <ActivityIndicator color={colors.brandPrimary} style={{ margin: spacing.xl }} />
      ) : tab === "listings" ? (
        <ListingsTab listings={q.data.listings} />
      ) : tab === "profile" ? (
        <ProfileTab initial={q.data.profile} userId={user!.id} />
      ) : (
        <SalesTab />
      )}
    </View>
  );
}

function ListingsTab({ listings }: { listings: Listing[] }) {
  const styles = useStyles();
  const router = useRouter();
  const { user } = useAuth();
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={{ flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" }}>
        <Button testID="creator-hub-new-listing" icon="add" label="New listing" onPress={() => router.push("/creator-hub/listing/new" as any)} />
        <Button testID="creator-hub-view-shop" variant="ghost" icon="storefront" label="View my shop" onPress={() => router.push(`/shop/${user!.id}` as any)} />
      </View>
      {listings.length === 0 ? <EmptyState testID="creator-hub-no-listings" icon="pricetags" title="No listings yet" text="Sell downloads, services or merch. Listings go live as soon as you save them." /> : null}
      {listings.map((l) => (
        <PressableScale key={l.id} testID={`creator-hub-listing-${l.id}`} onPress={() => router.push(`/creator-hub/listing/${l.id}` as any)} style={styles.row}>
          <View style={styles.rowThumb}>
            {l.images[0] ? <Image source={{ uri: mediaUrl(l.images[0]) }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <Ionicons name={KIND_META[l.kind].icon as any} size={24} color="#9CA3AF" />}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.rowTitle} numberOfLines={1}>{l.title}</Text>
            <Text style={styles.muted}>{KIND_META[l.kind].label} · {money(l.price_cents)}{l.checkout === "external" ? " · external" : ""}</Text>
            <Text style={styles.muted}>{l.views ?? 0} views · {l.sales ?? 0} sales · {usd(l.revenue_cents ?? 0)}</Text>
          </View>
          <Text style={[styles.status, l.sold_out ? styles.off : l.availability === "hidden" ? styles.off : styles.on]} testID={`creator-hub-status-${l.id}`}>
            {l.availability === "hidden" ? "HIDDEN" : l.sold_out ? "SOLD OUT" : "LIVE"}
          </Text>
        </PressableScale>
      ))}
    </ScrollView>
  );
}

function ProfileTab({ initial, userId }: { initial: HubProfile; userId: string }) {
  const styles = useStyles();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const [p, setP] = useState<HubProfile>(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => setP(initial), [initial]);
  const posts = useQuery({ queryKey: ["posts", { author: userId, hub: 1 }], queryFn: () => api<Post[]>(`/posts?author_id=${userId}&limit=30`) });
  const set = (patch: Partial<HubProfile>) => setP((x) => ({ ...x, ...patch }));
  const setProject = (i: number, patch: Partial<HubProject>) => set({ projects: p.projects.map((pr, j) => (j === i ? { ...pr, ...patch } : pr)) });
  const save = async () => {
    setBusy(true);
    try {
      const saved = await api<HubProfile>("/creator-hub/me/profile", { method: "PUT", body: p });
      setP(saved);
      qc.invalidateQueries({ queryKey: ["creator-hub-me"] });
      qc.invalidateQueries({ queryKey: ["creator-hub", userId] });
      toast("Creator profile saved", { type: "success" });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
    setBusy(false);
  };
  const projectImage = async (i: number) => {
    try {
      const path = await pickAndUploadSquareImage(toast, "Allow photo access to add a project image", [2, 1]);
      if (path) setProject(i, { image_path: path });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
  };
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.muted}>Banner, photo, bio and username are edited in Edit profile.</Text>
      <Button testID="creator-hub-edit-profile" small variant="ghost" icon="image-outline" label="Edit banner & bio" onPress={() => router.push("/edit-profile")} />
      <Text style={styles.label}>LAYOUT</Text>
      <ChipRow testID="creator-hub-layout">
        {LAYOUTS.map((l) => <Chip key={l.key} testID={`creator-hub-layout-${l.key}`} label={l.label} selected={p.layout === l.key} onPress={() => set({ layout: l.key as HubProfile["layout"] })} />)}
      </ChipRow>
      <Text style={styles.muted}>{LAYOUTS.find((l) => l.key === p.layout)?.hint}</Text>
      <Text style={styles.label}>ACCENT COLOUR</Text>
      <View style={{ flexDirection: "row", gap: spacing.sm }}>
        {ACCENTS.map((c) => (
          <PressableScale key={c} testID={`creator-hub-accent-${c.slice(1)}`} onPress={() => set({ accent_color: c })} style={[styles.swatch, { backgroundColor: c }, p.accent_color === c && styles.swatchOn]} />
        ))}
      </View>
      <Field label="CREATOR TYPE" testID="creator-hub-category" value={p.category} onChange={(v) => set({ category: v })} placeholder="Streamer, Artist, Coach…" max={40} />
      <Field label="HEADLINE" testID="creator-hub-headline" value={p.headline} onChange={(v) => set({ headline: v })} placeholder="What you make, in one line" max={80} />
      <Field label="ABOUT" testID="creator-hub-about" value={p.about} onChange={(v) => set({ about: v })} placeholder="Your story, what you offer, how to work with you" max={1500} multiline />
      <Field label="COMMUNITY CONTRIBUTIONS" testID="creator-hub-contributions" value={p.contributions} onChange={(v) => set({ contributions: v })} placeholder="Tournaments you run, guides you wrote…" max={600} multiline />

      <Text style={styles.label}>SOCIAL LINKS</Text>
      {p.links.map((l, i) => (
        <View key={i} style={{ flexDirection: "row", gap: spacing.sm, alignItems: "center" }}>
          <TextInput testID={`creator-hub-link-label-${i}`} value={l.label} onChangeText={(v) => set({ links: p.links.map((x, j) => (j === i ? { ...x, label: v } : x)) })} placeholder="YouTube" placeholderTextColor="#6B7280" maxLength={30} style={[styles.input, { width: 120 }]} />
          <TextInput testID={`creator-hub-link-url-${i}`} value={l.url} onChangeText={(v) => set({ links: p.links.map((x, j) => (j === i ? { ...x, url: v } : x)) })} placeholder="youtube.com/@you" placeholderTextColor="#6B7280" autoCapitalize="none" style={[styles.input, { flex: 1 }]} />
          <Button testID={`creator-hub-link-remove-${i}`} small variant="ghost" icon="close" label="" onPress={() => set({ links: p.links.filter((_, j) => j !== i) })} />
        </View>
      ))}
      {p.links.length < 8 ? <Button testID="creator-hub-add-link" small variant="ghost" icon="add" label="Add link" onPress={() => set({ links: [...p.links, { label: "", url: "" }] })} /> : null}

      <Text style={styles.label}>PROJECTS</Text>
      {p.projects.map((pr, i) => (
        <View key={i} style={styles.card}>
          <PressableScale testID={`creator-hub-project-image-${i}`} onPress={() => projectImage(i)} style={styles.projectImg}>
            {pr.image_path ? <Image source={{ uri: mediaUrl(pr.image_path) }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <Ionicons name="image-outline" size={24} color="#9CA3AF" />}
          </PressableScale>
          <TextInput testID={`creator-hub-project-title-${i}`} value={pr.title} onChangeText={(v) => setProject(i, { title: v })} placeholder="Project name" placeholderTextColor="#6B7280" maxLength={60} style={styles.input} />
          <TextInput testID={`creator-hub-project-desc-${i}`} value={pr.description} onChangeText={(v) => setProject(i, { description: v })} placeholder="Short description" placeholderTextColor="#6B7280" maxLength={300} style={styles.input} />
          <TextInput testID={`creator-hub-project-url-${i}`} value={pr.url} onChangeText={(v) => setProject(i, { url: v })} placeholder="Link (optional)" placeholderTextColor="#6B7280" autoCapitalize="none" style={styles.input} />
          <Button testID={`creator-hub-project-remove-${i}`} small variant="ghost" icon="trash-outline" label="Remove project" onPress={() => set({ projects: p.projects.filter((_, j) => j !== i) })} />
        </View>
      ))}
      {p.projects.length < 12 ? <Button testID="creator-hub-add-project" small variant="ghost" icon="add" label="Add project" onPress={() => set({ projects: [...p.projects, { title: "", description: "", image_path: null, url: "" }] })} /> : null}

      <Text style={styles.label}>FEATURED POSTS · {p.featured_post_ids.length}/6</Text>
      <ChipRow testID="creator-hub-featured">
        {(posts.data ?? []).map((po) => {
          const on = p.featured_post_ids.includes(po.id);
          return (
            <Chip key={po.id} testID={`creator-hub-feature-${po.id}`} icon={on ? "star" : "star-outline"} label={(po.title || po.body || "Post").slice(0, 28)} selected={on}
              onPress={() => set({ featured_post_ids: on ? p.featured_post_ids.filter((x) => x !== po.id) : [...p.featured_post_ids, po.id].slice(0, 6) })} />
          );
        })}
      </ChipRow>
      <Button testID="creator-hub-save-profile" icon="checkmark" label="Save creator profile" loading={busy} onPress={save} />
      <Button testID="creator-hub-view-profile" variant="ghost" label="View my profile" onPress={() => router.push(`/user/${userId}`)} />
    </ScrollView>
  );
}

function Field({ label, value, onChange, placeholder, max, multiline, testID }: { label: string; value: string; onChange: (v: string) => void; placeholder: string; max: number; multiline?: boolean; testID: string }) {
  const styles = useStyles();
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput testID={testID} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#6B7280" maxLength={max} multiline={multiline} style={[styles.input, multiline && { minHeight: 96, textAlignVertical: "top" }]} />
    </View>
  );
}

function PayoutCard({ pending, paid }: { pending: number; paid: number }) {
  const styles = useStyles();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const status = useQuery({ queryKey: ["payout-status"], queryFn: () => api<{ connected: boolean; payouts_enabled: boolean }>("/creator/payouts/status") });
  const setup = async () => {
    setBusy(true);
    try {
      const r = await api<{ url: string }>("/creator/payouts/onboard?back=/creator-hub", { method: "POST", body: { origin_url: window.location.origin } });
      window.location.href = r.url;
    } catch (e: any) {
      toast(e.message, { type: "error" });
      setBusy(false);
    }
  };
  const on = status.data?.payouts_enabled;
  return (
    <View style={styles.card} testID="creator-hub-payouts">
      <Text style={styles.label}>PAYOUTS</Text>
      <View style={{ flexDirection: "row", gap: spacing.lg, flexWrap: "wrap" }}>
        <View><Text style={styles.statNum} testID="creator-hub-payout-pending">{usd(pending)}</Text><Text style={styles.muted}>Waiting to be paid</Text></View>
        <View><Text style={styles.statNum} testID="creator-hub-payout-paid">{usd(paid)}</Text><Text style={styles.muted}>Paid to you</Text></View>
      </View>
      <Text style={styles.muted} testID="creator-hub-payout-status">
        {on ? "Payouts are on. Your 85% is sent to your Stripe account after each sale." : status.data?.connected ? "Finish your Stripe payout setup to get paid." : "Set up payouts with Stripe to receive your 85%. Earnings are saved until then."}
      </Text>
      {!on ? <Button testID="creator-hub-payout-setup" small icon="card" label={status.data?.connected ? "Finish payout setup" : "Set up payouts"} loading={busy} onPress={setup} /> : null}
    </View>
  );
}

function SalesTab() {
  const styles = useStyles();
  const { colors } = useTheme();
  const q = useQuery({ queryKey: ["creator-hub-sales"], queryFn: () => api<Sales>("/creator-hub/sales") });
  const d = q.data;
  if (!d) return <ActivityIndicator color={colors.brandPrimary} style={{ margin: spacing.xl }} />;
  const max = Math.max(1, ...d.daily.map((x) => x.earned_cents));
  const stats: [string, string][] = [
    ["EARNED (30 DAYS)", usd(d.totals.earned_30d_cents)], ["ORDERS (30 DAYS)", String(d.totals.orders_30d)],
    ["ALL-TIME EARNINGS", usd(d.totals.earned_cents)], ["LISTING VIEWS", String(d.totals.views)],
  ];
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.stats}>
        {stats.map(([k, v]) => (
          <View key={k} style={styles.stat}>
            <Text style={styles.statNum} testID={`creator-hub-stat-${k.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>{v}</Text>
            <Text style={styles.label}>{k}</Text>
          </View>
        ))}
      </View>
      <PayoutCard pending={d.totals.pending_cents} paid={d.totals.paid_cents} />
      <Text style={styles.muted}>You keep 85% of each Randevu sale. Sales through your own shop links aren't counted here.</Text>
      {d.daily.length ? (
        <View style={styles.chart} testID="creator-hub-chart">
          {d.daily.map((x) => (
            <View key={x.day} style={{ flex: 1, alignItems: "center", gap: 4 }}>
              <View style={{ width: "70%", height: Math.max(4, (x.earned_cents / max) * 120), backgroundColor: colors.brandPrimary, borderRadius: 4 }} />
              <Text style={styles.tiny}>{x.day.slice(5)}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <Text style={styles.label}>RECENT ORDERS</Text>
      {d.orders.length === 0 ? <Text style={styles.muted} testID="creator-hub-no-orders">No orders yet.</Text> : null}
      {d.orders.map((o) => (
        <View key={o.id} style={styles.row} testID={`creator-hub-order-${o.id}`}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.rowTitle} numberOfLines={1}>{o.title}</Text>
            <Text style={styles.muted}>@{o.buyer.username} · {new Date(o.created_at).toLocaleDateString()}</Text>
            {o.shipping?.address ? (
              <Text style={styles.muted}>Ship to {o.shipping.name}: {[o.shipping.address.line1, o.shipping.address.line2, o.shipping.address.city, o.shipping.address.state, o.shipping.address.postal_code, o.shipping.address.country].filter(Boolean).join(", ")}</Text>
            ) : null}
          </View>
          <Text style={styles.rowTitle}>+{usd(o.creator_cents)}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  page: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl, maxWidth: 820, width: "100%", alignSelf: "center" },
  label: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1.5, color: c.muted },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: c.muted },
  tiny: { fontFamily: fonts.body, fontSize: 10, color: c.muted },
  input: { backgroundColor: c.surfaceSecondary, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 10, color: c.onSurface, fontFamily: fonts.body, fontSize: 15, borderWidth: 1, borderColor: c.surfaceTertiary },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceSecondary },
  rowThumb: { width: 56, height: 56, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontFamily: fonts.bodySemi, fontSize: 15, color: c.onSurface },
  status: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, overflow: "hidden" },
  on: { backgroundColor: c.brandPrimary, color: c.onBrandPrimary },
  off: { backgroundColor: c.surfaceTertiary, color: c.muted },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 3, borderColor: "transparent" },
  swatchOn: { borderColor: c.onSurface },
  card: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceSecondary },
  projectImg: { height: 110, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  stat: { flexGrow: 1, minWidth: 150, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, gap: 4 },
  statNum: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
  chart: { flexDirection: "row", alignItems: "flex-end", height: 150, gap: 4, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceSecondary },
}));
