import React, { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@/src/components/Icon";

import { api } from "@/src/api";
import { BadgeDef, setBadges } from "@/src/badges";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Button, StackHeader } from "@/src/components/ui";

type AdminBadge = BadgeDef & { for_sale: boolean; price_cents: number; hidden: boolean };
const ICONS = ["trophy", "videocam", "sparkles", "shield-checkmark", "medal", "school", "flame", "help-buoy", "diamond", "flash", "star", "rocket",
  "heart", "skull", "planet", "game-controller", "headset", "bonfire", "moon", "sunny", "paw", "leaf", "flag", "ribbon"];
const COLORS = ["#D4FF00", "#00E5FF", "#FFEA00", "#FF4081", "#69F0AE", "#FF9100", "#FF5252", "#40C4FF", "#FFC233", "#B388FF", "#FFFFFF"];
const EMPTY = { label: "", icon: "star", color: "#D4FF00", for_sale: false, price: "0", hidden: false };

function Editor({ badge, onSaved, onCancel }: { badge: AdminBadge | null; onSaved: () => void; onCancel: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [f, setF] = useState(badge ? { label: badge.label, icon: badge.icon, color: badge.color, for_sale: badge.for_sale, price: (badge.price_cents / 100).toFixed(2), hidden: badge.hidden } : EMPTY);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const body = { label: f.label, icon: f.icon, color: f.color, for_sale: f.for_sale, price_cents: Math.round(parseFloat(f.price || "0") * 100), hidden: f.hidden };
      await api(badge ? `/admin/badges/${badge.id}` : "/admin/badges", { method: badge ? "PUT" : "POST", body });
      toast(badge ? "Badge updated" : "Badge created", { type: "success" });
      onSaved();
    } catch (e: any) { toast(e.message, { type: "error" }); } finally { setBusy(false); }
  };
  return (
    <View style={styles.editor} testID="badge-editor">
      <View style={styles.row}>
        <View style={[styles.preview, { borderColor: f.color, backgroundColor: `${f.color}22` }]}><Ionicons name={f.icon as any} size={28} color={f.color} /></View>
        <TextInput testID="badge-label-input" value={f.label} onChangeText={(v) => setF({ ...f, label: v })} maxLength={24} placeholder="Badge name" placeholderTextColor={colors.muted} style={[styles.input, { flex: 1 }]} />
      </View>
      <Text style={styles.label}>ICON</Text>
      <View style={styles.wrap}>{ICONS.map((i) => (
        <Pressable key={i} testID={`badge-icon-${i}`} onPress={() => setF({ ...f, icon: i })} style={[styles.iconBtn, f.icon === i && { borderColor: f.color }]}><Ionicons name={i as any} size={20} color={f.icon === i ? f.color : colors.onSurfaceSecondary} /></Pressable>
      ))}</View>
      <Text style={styles.label}>COLOR</Text>
      <View style={styles.wrap}>
        {COLORS.map((c) => <Pressable key={c} testID={`badge-color-${c.slice(1)}`} onPress={() => setF({ ...f, color: c })} style={[styles.swatch, { backgroundColor: c }, f.color === c && styles.swatchOn]} />)}
        <TextInput testID="badge-color-input" value={f.color} onChangeText={(v) => setF({ ...f, color: v })} maxLength={7} style={[styles.input, { width: 110 }]} />
      </View>
      <View style={styles.row}><Switch testID="badge-for-sale-switch" value={f.for_sale} onValueChange={(v) => setF({ ...f, for_sale: v })} /><Text style={styles.text}>Sell in the Badge Store</Text></View>
      {f.for_sale ? (
        <View style={styles.row}><Text style={styles.text}>Monthly price $</Text><TextInput testID="badge-price-input" value={f.price} onChangeText={(v) => setF({ ...f, price: v })} keyboardType="decimal-pad" style={[styles.input, { width: 110 }]} /></View>
      ) : null}
      <View style={styles.row}><Switch testID="badge-hidden-switch" value={f.hidden} onValueChange={(v) => setF({ ...f, hidden: v })} /><Text style={styles.text}>Hidden (not shown anywhere, can't be bought)</Text></View>
      <View style={styles.row}>
        <Button testID="badge-save-button" small label={badge ? "Save badge" : "Create badge"} loading={busy} disabled={f.label.trim().length < 2} onPress={save} />
        <Button testID="badge-cancel-button" small variant="ghost" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

export default function AdminBadges() {
  const styles = useStyles();
  const { colors } = useTheme();
  const q = useQuery({ queryKey: ["admin-badges"], queryFn: () => api<AdminBadge[]>("/admin/badges") });
  const [editing, setEditing] = useState<AdminBadge | "new" | null>(null);
  const saved = async () => {
    setEditing(null);
    const r = await q.refetch();
    setBadges((r.data ?? []).filter((b) => !b.hidden));
  };
  return (
    <View style={styles.root}>
      <StackHeader title="Manage badges" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl }}>
        <Text style={styles.text}>Edit names, icons and colours, choose which badges are sold in the Badge Store, and set their monthly prices. Price changes apply to new subscribers right away; current subscribers keep their price.</Text>
        {q.isError ? <Text style={styles.text} testID="admin-badges-error">{(q.error as Error).message}</Text> : null}
        {editing === "new" ? <Editor badge={null} onSaved={saved} onCancel={() => setEditing(null)} /> : (
          <Button testID="badge-new-button" small icon="add" label="New badge" onPress={() => setEditing("new")} />
        )}
        {q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
        {(q.data ?? []).map((b) => editing !== "new" && editing?.id === b.id ? (
          <Editor key={b.id} badge={b} onSaved={saved} onCancel={() => setEditing(null)} />
        ) : (
          <Pressable key={b.id} testID={`admin-badge-${b.id}`} onPress={() => setEditing(b)} style={[styles.item, b.hidden && { opacity: 0.5 }]}>
            <View style={[styles.preview, { borderColor: b.color, backgroundColor: `${b.color}22` }]}><Ionicons name={b.icon as any} size={22} color={b.color} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{b.label}</Text>
              <Text style={styles.meta}>{b.hidden ? "Hidden" : b.for_sale ? `For sale · $${(b.price_cents / 100).toFixed(2)}/month` : "Awarded by admins"}</Text>
            </View>
            <Ionicons name="create-outline" size={18} color={colors.muted} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  editor: { gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.brandPrimary },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, alignItems: "center" },
  preview: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  iconBtn: { width: 40, height: 40, borderRadius: radius.md, borderWidth: 2, borderColor: "transparent", backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: "transparent" },
  swatchOn: { borderColor: c.onSurface },
  input: { borderRadius: radius.md, backgroundColor: c.surfaceTertiary, paddingHorizontal: spacing.md, paddingVertical: 10, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
  label: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 2, color: c.muted },
  text: { fontFamily: fonts.body, fontSize: 14, color: c.onSurfaceSecondary },
  name: { fontFamily: fonts.display, fontSize: 17, color: c.onSurface },
  meta: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
}));
