import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@/src/components/Icon";

import { api, BACKEND_URL, getApiToken } from "@/src/api";
import { EMOTE_CATEGORIES, EmotePack, emoteSrc } from "@/src/emotes";
import { uploadForm } from "@/src/utils/upload";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Button, Chip, StackHeader } from "@/src/components/ui";

export default function PackEditor() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ["creator-pack", id], queryFn: () => api<EmotePack>(`/creator/packs/${id}`) });
  const p = q.data;
  const [form, setForm] = useState({ name: "", description: "", category: "Other", price: "0", until: "" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  useEffect(() => {
    if (p) setForm({ name: p.name, description: p.description, category: p.category, price: (p.price_cents / 100).toFixed(2), until: p.available_until ?? "" });
  }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    try { await fn(); if (ok) toast(ok, { type: "success" }); await q.refetch(); qc.invalidateQueries({ queryKey: ["creator-me"] }); }
    catch (e: any) { toast(e.message, { type: "error" }); } finally { setBusy(null); }
  };
  const save = (extra: Record<string, unknown> = {}, ok = "Pack saved") => run("save", () => {
    const cents = Math.round(parseFloat(form.price || "0") * 100);
    return api(`/creator/packs/${id}`, { method: "PUT", body: { name: form.name, description: form.description, category: form.category,
      pricing_type: cents === 0 ? "free" : "one_time", price_cents: cents, available_until: form.until || undefined, ...extra } });
  }, ok);
  const upload = () => run("upload", async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 1 });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    const r = await uploadForm(`${BACKEND_URL}/api/creator/packs/${id}/emotes`, {
      headers: { Authorization: `Bearer ${getApiToken()}` }, fields: { shortcode: code },
      files: { file: { uri: a.uri, name: a.fileName ?? "emote.png", mimeType: a.mimeType ?? "image/png" } },
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.detail ?? "Upload failed");
    setCode("");
  }, "Emote added");

  if (q.isLoading) return <View style={styles.root}><StackHeader title="Edit pack" /><ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xxl }} /></View>;
  if (!p) return <View style={styles.root}><StackHeader title="Edit pack" /><Text style={styles.meta}>Pack not found.</Text></View>;
  return (
    <View style={styles.root}>
      <StackHeader title="Edit pack" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl }}>
        <Text style={styles.status} testID="editor-status">STATUS: {p.status.toUpperCase()} · {p.sales_count} sold</Text>
        <TextInput testID="editor-name" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} maxLength={40} placeholder="Pack name" placeholderTextColor={colors.muted} style={styles.input} />
        <TextInput testID="editor-description" value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} maxLength={300} multiline placeholder="Describe your pack" placeholderTextColor={colors.muted} style={[styles.input, { minHeight: 80 }]} />
        <View style={styles.chips}>{EMOTE_CATEGORIES.map((c) => <Chip key={c} testID={`editor-cat-${c}`} label={c} selected={form.category === c} onPress={() => setForm({ ...form, category: c })} />)}</View>
        <Text style={styles.label}>PRICE (USD, 0 = FREE)</Text>
        <TextInput testID="editor-price" value={form.price} onChangeText={(v) => setForm({ ...form, price: v })} keyboardType="decimal-pad" style={styles.input} />
        <Text style={styles.meta}>Change the price anytime and tap Save. New buyers pay the new price right away; people who already own the pack keep it.</Text>
        <Text style={styles.label}>LIMITED UNTIL (OPTIONAL, YYYY-MM-DD)</Text>
        <TextInput testID="editor-until" value={form.until} onChangeText={(v) => setForm({ ...form, until: v })} placeholder="2027-01-31" placeholderTextColor={colors.muted} style={styles.input} />
        <View style={styles.chips}>
          <Button testID="editor-save" small label="Save changes" loading={busy === "save"} onPress={() => save()} />
          {p.status !== "published" ? <Button testID="editor-publish" small variant="secondary" label="Publish" onPress={() => save({ status: "published" }, "Pack is live in the marketplace")} />
            : <Button testID="editor-unpublish" small variant="ghost" label="Unpublish" onPress={() => save({ status: "unlisted" }, "Pack hidden from the marketplace")} />}
          <Button testID="editor-remove" small variant="ghost" label={confirmRemove ? "Tap again to remove" : "Remove pack"} onPress={() => {
            if (!confirmRemove) { setConfirmRemove(true); return; }
            run("remove", () => api(`/creator/packs/${id}`, { method: "DELETE" }), "Pack removed. Buyers keep their emotes.").then(() => router.replace("/creator" as any));
          }} />
        </View>

        <Text style={styles.label}>EMOTES ({p.emotes?.length ?? 0}/50)</Text>
        <Text style={styles.meta}>PNG, JPG, WEBP or GIF · 32-512px, roughly square · up to 1MB (2MB for GIFs)</Text>
        <View style={styles.chips}>
          <TextInput testID="editor-shortcode" value={code} onChangeText={(v) => setCode(v.toLowerCase().replace(/[^a-z0-9_]/g, ""))} maxLength={32} placeholder="shortcode e.g. gghype" placeholderTextColor={colors.muted} style={[styles.input, { flex: 1, minWidth: 180 }]} />
          <Button testID="editor-upload" small icon="cloud-upload-outline" label="Upload emote" loading={busy === "upload"} disabled={code.length < 2} onPress={upload} />
        </View>
        <View style={styles.grid}>
          {(p.emotes ?? []).map((e) => (
            <View key={e.id} style={[styles.tile, p.cover_emote_id === e.id && { borderColor: colors.brandPrimary }]} testID={`editor-emote-${e.shortcode}`}>
              {e.url ? <Image source={{ uri: emoteSrc(e.url) }} style={{ width: 52, height: 52 }} resizeMode="contain" /> : null}
              <Text style={styles.code} numberOfLines={1}>:{e.shortcode}:</Text>
              <View style={{ flexDirection: "row", gap: spacing.sm }}>
                <Pressable testID={`editor-cover-${e.shortcode}`} hitSlop={6} onPress={() => run("cover", () => api(`/creator/packs/${id}`, { method: "PUT", body: { cover_emote_id: e.id } }), "Cover updated")}>
                  <Ionicons name={p.cover_emote_id === e.id ? "star" : "star-outline"} size={16} color={colors.brandPrimary} />
                </Pressable>
                <Pressable testID={`editor-delete-${e.shortcode}`} hitSlop={6} onPress={() => run("del", () => api(`/creator/emotes/${e.id}`, { method: "DELETE" }), "Emote removed")}>
                  <Ionicons name="trash-outline" size={16} color={colors.error} />
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  status: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 1, color: c.brandPrimary },
  label: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 2, color: c.muted, marginTop: spacing.sm },
  meta: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
  input: { borderRadius: radius.md, backgroundColor: c.surfaceTertiary, paddingHorizontal: spacing.lg, paddingVertical: 12, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, alignItems: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  tile: { width: 100, height: 118, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: "transparent", alignItems: "center", justifyContent: "center", gap: 4 },
  code: { fontFamily: fonts.body, fontSize: 11, color: c.muted, maxWidth: 92 },
}));
