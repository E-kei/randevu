import React, { useEffect, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@/src/components/Icon";
import { api, mediaUrl } from "@/src/api";
import { useAuth } from "@/src/auth";
import { isCreator, KIND_META, Listing, ListingKind, pickAndUploadCreatorFile } from "@/src/creatorHub";
import { pickAndUploadSquareImage } from "@/src/pickImage";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Button, Chip, ChipRow, EmptyState, StackHeader } from "@/src/components/ui";
import { PressableScale } from "@/src/components/PressableScale";

type Form = {
  kind: ListingKind; title: string; description: string; images: string[]; price: string; checkout: "randevu" | "external";
  external_url: string; availability: "available" | "sold_out" | "hidden"; stock: string; file: { id: string; filename: string } | null; delivery_note: string;
};
const EMPTY: Form = { kind: "digital", title: "", description: "", images: [], price: "", checkout: "randevu", external_url: "", availability: "available", stock: "", file: null, delivery_note: "" };

export default function ListingEditor() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === "new";
  const me = useQuery({ queryKey: ["creator-hub-me"], queryFn: () => api<{ listings: Listing[] }>("/creator-hub/me"), enabled: isCreator(user) });
  const existing = me.data?.listings.find((l) => l.id === id);
  const [f, setF] = useState<Form>(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (existing) {
      setF({
        kind: existing.kind, title: existing.title, description: existing.description, images: existing.images, price: (existing.price_cents / 100).toFixed(2),
        checkout: existing.checkout, external_url: existing.external_url, availability: existing.availability, stock: existing.stock == null ? "" : String(existing.stock),
        file: existing.file ? { id: existing.file.id, filename: existing.file.filename } : null, delivery_note: existing.delivery_note ?? "",
      });
    }
  }, [existing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<Form>) => setF((x) => ({ ...x, ...patch }));

  if (!isCreator(user)) return <View style={styles.root}><StackHeader title="Listing" /><EmptyState testID="listing-editor-locked" icon="lock-closed" title="For Content Creators" text="Only creators can manage listings." /></View>;
  if (me.isLoading) return <View style={[styles.root, { justifyContent: "center" }]}><ActivityIndicator color={colors.brandPrimary} /></View>;
  if (!isNew && !existing) return <View style={styles.root}><StackHeader title="Listing" /><EmptyState testID="listing-editor-missing" icon="alert-circle" title="Listing not found" text="It may have been removed." /></View>;

  const addImage = async () => {
    setBusy("image");
    try {
      const path = await pickAndUploadSquareImage(toast, "Allow photo access to add product photos", [4, 3]);
      if (path) set({ images: [...f.images, path].slice(0, 6) });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
    setBusy(null);
  };
  const addFile = async () => {
    if (Platform.OS !== "web") return toast("Upload files from the website", { type: "info" });
    setBusy("file");
    try {
      const r = await pickAndUploadCreatorFile();
      if (r) set({ file: { id: r.id, filename: r.filename } });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
    setBusy(null);
  };
  const save = async () => {
    const cents = Math.round(parseFloat(f.price || "0") * 100);
    if (Number.isNaN(cents) || cents < 0) return toast("Enter a valid price", { type: "error" });
    setBusy("save");
    try {
      const body = {
        kind: f.kind, title: f.title.trim(), description: f.description.trim(), images: f.images, price_cents: cents, checkout: f.checkout,
        external_url: f.checkout === "external" ? f.external_url.trim() : "", availability: f.availability,
        stock: f.kind === "digital" || f.stock.trim() === "" ? null : parseInt(f.stock, 10), file_id: f.kind === "digital" ? f.file?.id ?? null : null,
        delivery_note: f.delivery_note.trim(),
      };
      await api(isNew ? "/creator-hub/listings" : `/creator-hub/listings/${id}`, { method: isNew ? "POST" : "PUT", body });
      qc.invalidateQueries({ queryKey: ["creator-hub-me"] });
      qc.invalidateQueries({ queryKey: ["creator-hub", user!.id] });
      qc.invalidateQueries({ queryKey: ["listing", id] });
      toast(isNew ? "Listing is live" : "Listing saved", { type: "success" });
      router.replace("/creator-hub" as any);
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
    setBusy(null);
  };
  const remove = async () => {
    if (typeof window !== "undefined" && !window.confirm("Remove this listing from your shop? Past buyers keep what they bought.")) return;
    setBusy("remove");
    try {
      await api(`/creator-hub/listings/${id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["creator-hub-me"] });
      qc.invalidateQueries({ queryKey: ["creator-hub", user!.id] });
      toast("Listing removed", { type: "success" });
      router.replace("/creator-hub" as any);
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
    setBusy(null);
  };

  return (
    <View style={styles.root}>
      <StackHeader title={isNew ? "New listing" : "Edit listing"} />
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.label}>WHAT ARE YOU SELLING?</Text>
        <ChipRow testID="listing-kind">
          {(Object.keys(KIND_META) as ListingKind[]).map((k) => <Chip key={k} testID={`listing-kind-${k}`} icon={KIND_META[k].icon} label={KIND_META[k].label} selected={f.kind === k} onPress={() => set({ kind: k })} />)}
        </ChipRow>
        <Text style={styles.label}>TITLE</Text>
        <TextInput testID="listing-title-input" value={f.title} onChangeText={(v) => set({ title: v })} maxLength={80} placeholder="Aim training guide" placeholderTextColor="#6B7280" style={styles.input} />
        <Text style={styles.label}>DESCRIPTION</Text>
        <TextInput testID="listing-description-input" value={f.description} onChangeText={(v) => set({ description: v })} maxLength={3000} multiline placeholder="What buyers get" placeholderTextColor="#6B7280" style={[styles.input, { minHeight: 110, textAlignVertical: "top" }]} />
        <Text style={styles.label}>PHOTOS · {f.images.length}/6</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {f.images.map((p, i) => (
            <View key={p} style={styles.img}>
              <Image source={{ uri: mediaUrl(p) }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
              <PressableScale testID={`listing-image-remove-${i}`} onPress={() => set({ images: f.images.filter((x) => x !== p) })} style={styles.imgX}>
                <Ionicons name="close" size={14} color="#fff" />
              </PressableScale>
            </View>
          ))}
          {f.images.length < 6 ? (
            <PressableScale testID="listing-add-image" onPress={addImage} style={[styles.img, styles.addImg]}>
              {busy === "image" ? <ActivityIndicator color={colors.brandPrimary} /> : <Ionicons name="add" size={26} color={colors.brandPrimary} />}
            </PressableScale>
          ) : null}
        </View>
        <Text style={styles.label}>HOW DO BUYERS PAY?</Text>
        <ChipRow testID="listing-checkout">
          <Chip testID="listing-checkout-randevu" icon="card" label="On Randevu" selected={f.checkout === "randevu"} onPress={() => set({ checkout: "randevu" })} />
          <Chip testID="listing-checkout-external" icon="open-outline" label="My own shop link" selected={f.checkout === "external"} onPress={() => set({ checkout: "external" })} />
        </ChipRow>
        <Text style={styles.muted}>{f.checkout === "randevu" ? "Secure card checkout. You keep 85%, Randevu keeps 15%." : "Buyers are sent to your link; Randevu takes no cut and doesn't track the sale."}</Text>
        {f.checkout === "external" ? (
          <TextInput testID="listing-external-url" value={f.external_url} onChangeText={(v) => set({ external_url: v })} autoCapitalize="none" placeholder="https://yourshop.com/item" placeholderTextColor="#6B7280" style={styles.input} />
        ) : null}
        <Text style={styles.label}>PRICE (USD)</Text>
        <TextInput testID="listing-price-input" value={f.price} onChangeText={(v) => set({ price: v.replace(/[^0-9.]/g, "") })} keyboardType="decimal-pad" placeholder="4.99" placeholderTextColor="#6B7280" style={[styles.input, { width: 160 }]} />
        {f.kind === "digital" ? (
          <>
            <Text style={styles.label}>FILE BUYERS DOWNLOAD</Text>
            <Button testID="listing-upload-file" variant="secondary" icon="cloud-upload-outline" loading={busy === "file"} label={f.file ? `Replace ${f.file.filename}` : "Upload file (max 60MB)"} onPress={addFile} />
            {f.file ? <Text style={styles.muted} testID="listing-file-name">Attached: {f.file.filename}. Only buyers can download it.</Text> : null}
          </>
        ) : (
          <>
            <Text style={styles.label}>{f.kind === "physical" ? "STOCK (LEAVE EMPTY FOR UNLIMITED)" : "SPOTS AVAILABLE (OPTIONAL)"}</Text>
            <TextInput testID="listing-stock-input" value={f.stock} onChangeText={(v) => set({ stock: v.replace(/[^0-9]/g, "") })} keyboardType="number-pad" placeholder="∞" placeholderTextColor="#6B7280" style={[styles.input, { width: 160 }]} />
          </>
        )}
        <Text style={styles.label}>NOTE FOR BUYERS AFTER PURCHASE</Text>
        <TextInput testID="listing-delivery-note" value={f.delivery_note} onChangeText={(v) => set({ delivery_note: v })} maxLength={500} multiline placeholder={f.kind === "service" ? "DM me with your rank and preferred times" : "Thanks! Ships in 3–5 days"} placeholderTextColor="#6B7280" style={[styles.input, { minHeight: 70, textAlignVertical: "top" }]} />
        <Text style={styles.label}>AVAILABILITY</Text>
        <ChipRow testID="listing-availability">
          <Chip testID="listing-availability-available" label="Available" selected={f.availability === "available"} onPress={() => set({ availability: "available" })} />
          <Chip testID="listing-availability-sold_out" label="Sold out" selected={f.availability === "sold_out"} onPress={() => set({ availability: "sold_out" })} />
          <Chip testID="listing-availability-hidden" label="Hidden" selected={f.availability === "hidden"} onPress={() => set({ availability: "hidden" })} />
        </ChipRow>
        <Button testID="listing-save-button" icon="checkmark" label={isNew ? "Publish listing" : "Save changes"} loading={busy === "save"} onPress={save} />
        {!isNew ? <Button testID="listing-remove-button" variant="ghost" icon="trash-outline" label="Remove listing" loading={busy === "remove"} onPress={remove} /> : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  page: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl, maxWidth: 720, width: "100%", alignSelf: "center" },
  label: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1.5, color: c.muted },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: c.muted },
  input: { backgroundColor: c.surfaceSecondary, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 10, color: c.onSurface, fontFamily: fonts.body, fontSize: 15, borderWidth: 1, borderColor: c.surfaceTertiary },
  img: { width: 96, height: 72, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.surfaceSecondary },
  addImg: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderStyle: "dashed", borderColor: c.brandPrimary },
  imgX: { position: "absolute", top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(0,0,0,0.7)", alignItems: "center", justifyContent: "center" },
}));
