import React, { useMemo, useState } from "react";
import { Image, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@/src/components/Icon";

import { api } from "@/src/api";
import { Emote, emoteSrc, LibraryPack, pushRecentEmote, recentEmoteIds } from "@/src/emotes";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { Button, Chip } from "@/src/components/ui";

function Tile({ e, onPress }: { e: Emote; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID={`picker-emote-${e.shortcode}`} onPress={onPress} style={({ hovered }: any) => [styles.tile, hovered && styles.tileHover]} accessibilityLabel={`:${e.shortcode}:`}>
      {e.url ? <Image source={{ uri: emoteSrc(e.url) }} style={[styles.img, e.locked && { opacity: 0.35 }]} resizeMode="contain" /> : <Ionicons name="lock-closed" size={20} color={colors.muted} />}
      {e.locked ? <View style={styles.lock}><Ionicons name="lock-closed" size={10} color={colors.onBrandPrimary} /></View> : null}
      <Text style={styles.code} numberOfLines={1}>:{e.shortcode}:</Text>
    </Pressable>
  );
}

// Emote button + sheet: search (owned + locked), recent, and owned packs as categories.
export function EmotePicker({ onPick, testID }: { onPick: (code: string) => void; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<string>("recent");
  const lib = useQuery({ queryKey: ["emote-library"], queryFn: () => api<LibraryPack[]>("/emotes/library"), enabled: open });
  const search = useQuery({ queryKey: ["emote-search", q], queryFn: () => api<Emote[]>(`/emotes/search?q=${encodeURIComponent(q)}`), enabled: open && q.trim().length > 0 });
  const all = useMemo(() => (lib.data ?? []).flatMap((p) => p.emotes), [lib.data]);
  const recent = useMemo(() => {
    const byId = new Map(all.map((e) => [e.id, e]));
    return recentEmoteIds().map((id) => byId.get(id)).filter(Boolean) as Emote[];
  }, [all, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (e: Emote) => {
    if (e.locked) {
      setOpen(false);
      router.push(`/emotes/pack/${e.pack_id}` as any);
      return;
    }
    pushRecentEmote(e.id);
    onPick(e.shortcode);
    setOpen(false);
  };
  const shown: Emote[] = q.trim() ? search.data ?? [] : tab === "recent" ? recent : lib.data?.find((p) => p.id === tab)?.emotes ?? [];

  return (
    <>
      <Pressable testID={testID} onPress={() => setOpen(true)} style={styles.trigger} hitSlop={6} accessibilityLabel="Add emote">
        <Ionicons name="happy-outline" size={22} color={colors.onSurfaceSecondary} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} testID="emote-picker-backdrop">
          <Pressable style={styles.sheet} onPress={() => {}} testID="emote-picker">
            <View style={styles.head}>
              <TextInput testID="emote-picker-search" value={q} onChangeText={setQ} placeholder="Search emotes, e.g. hype" placeholderTextColor={colors.muted} style={styles.search} autoFocus />
              <Pressable testID="emote-picker-close" onPress={() => setOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.onSurface} />
              </Pressable>
            </View>
            {!q.trim() ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.sm }}>
                <Chip testID="emote-tab-recent" icon="time" label="Recent" selected={tab === "recent"} onPress={() => setTab("recent")} />
                {(lib.data ?? []).map((p) => (
                  <Chip key={p.id} testID={`emote-tab-${p.id}`} label={p.name} selected={tab === p.id} onPress={() => setTab(p.id)} />
                ))}
              </ScrollView>
            ) : null}
            <ScrollView style={{ maxHeight: 280 }} contentContainerStyle={styles.grid}>
              {shown.map((e) => <Tile key={e.id} e={e} onPress={() => pick(e)} />)}
              {!shown.length ? (
                <Text style={styles.empty} testID="emote-picker-empty">
                  {q.trim() ? "No emotes match that." : tab === "recent" ? (all.length ? "Emotes you use show up here." : "You don't own any emotes yet.") : "This pack is empty."}
                </Text>
              ) : null}
            </ScrollView>
            <Button testID="emote-picker-browse" small variant="ghost" icon="storefront-outline" label="Browse emote marketplace" onPress={() => { setOpen(false); router.push("/emotes" as any); }} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  trigger: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", alignItems: "center", padding: spacing.lg },
  sheet: { width: "100%", maxWidth: 460, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.lg, gap: spacing.sm },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  search: { flex: 1, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, paddingHorizontal: spacing.md, paddingVertical: 10, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, paddingVertical: spacing.sm },
  tile: { width: 72, height: 78, borderRadius: radius.md, alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: c.surfaceTertiary },
  tileHover: { backgroundColor: c.surface },
  img: { width: 40, height: 40 },
  lock: { position: "absolute", top: 4, right: 4, width: 16, height: 16, borderRadius: 8, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  code: { fontFamily: fonts.body, fontSize: 10, color: c.muted, maxWidth: 66 },
  empty: { fontFamily: fonts.body, color: c.muted, padding: spacing.md },
}));
