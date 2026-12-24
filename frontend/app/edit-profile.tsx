import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";

import { api, mediaUrl, User } from "@/src/api";
import { useAuth } from "@/src/auth";
import { GAMES, PLATFORMS } from "@/src/games";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Avatar, Button, Chip, StackHeader } from "@/src/components/ui";
import { Image } from "expo-image";
import { ColorPicker } from "@/src/components/ColorPicker";
import { UsernameEditor } from "@/src/components/UsernameEditor";
import { BadgePill } from "@/src/components/Badge";
import { pickAndUploadSquareImage } from "@/src/pickImage";
import { NewsTopicChips } from "@/src/components/NewsTopicChips";

export default function EditProfile() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { user, setUser } = useAuth();
  const [bio, setBio] = useState(user?.bio ?? "");
  const [games, setGames] = useState<string[]>(user?.games ?? []);
  const [platforms, setPlatforms] = useState<string[]>(user?.platforms ?? []);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<string | null>(user?.avatar_path ?? null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [badge, setBadge] = useState<string | null>(user?.featured_badge ?? null);
  const owned = user?.badges ?? [];
  const [banner, setBanner] = useState<string | null>(user?.banner_path ?? null);
  const [bannerBusy, setBannerBusy] = useState(false);
  const pickBanner = async () => {
    setBannerBusy(true);
    try {
      const path = await pickAndUploadSquareImage(toast, "Allow photo access to set a banner", [3, 1]);
      if (path) setBanner(path);
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setBannerBusy(false);
    }
  };
  const [color, setColor] = useState<string | null>(user?.avatar_color ?? null);
  const [topics, setTopics] = useState<string[]>(user?.news_topics ?? []);
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!user || loadedFor.current === user.id) return;
    loadedFor.current = user.id;
    setBio(user.bio ?? "");
    setGames(user.games ?? []);
    setPlatforms(user.platforms ?? []);
    setPhoto(user.avatar_path ?? null);
    setBanner(user.banner_path ?? null);
    setBadge(user.featured_badge ?? null);
    setColor(user.avatar_color);
    setTopics(user.news_topics ?? []);
  }, [user]);

  const pickPhoto = async () => {
    setPhotoBusy(true);
    try {
      const path = await pickAndUploadSquareImage(toast, "Allow photo access to set a profile picture");
      if (path) setPhoto(path);
    } catch (e: any) {
      toast(e.message ?? "Upload failed", { type: "error" });
    } finally {
      setPhotoBusy(false);
    }
  };
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const save = async () => {
    setBusy(true);
    try {
      const u = await api<User>("/users/me", { method: "PUT", body: { bio, games, platforms, avatar_path: photo ?? "", banner_path: banner ?? "", featured_badge: badge ?? "", avatar_color: color ?? undefined, news_topics: topics } });
      setUser(u);
      qc.invalidateQueries({ queryKey: ["user"] });
      qc.invalidateQueries({ queryKey: ["posts"] });
      toast("Profile updated", { type: "success" });
      router.back();
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <StackHeader title="Edit profile" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl, gap: spacing.sm }}>
        <Text style={styles.label}>GAMERTAG</Text>
        <UsernameEditor />
        <Text style={styles.label}>PROFILE PICTURE</Text>
        <View style={styles.photoRow}>
          {user ? <Avatar testID="edit-avatar-preview" name={user.username} color={color ?? user.avatar_color} photo={photo} size={72} /> : null}
          <View style={{ flex: 1, gap: spacing.sm }}>
            <Button testID="edit-photo-button" small variant="secondary" icon="image-outline" label={photo ? "Change photo" : "Upload photo"} loading={photoBusy} onPress={pickPhoto} />
            {photo ? <Button testID="edit-photo-remove" small variant="ghost" icon="trash-outline" label="Use letters instead" onPress={() => setPhoto(null)} /> : null}
          </View>
          {photoBusy ? <ActivityIndicator color={colors.brandPrimary} /> : null}
        </View>
        <Text style={styles.label}>PROFILE BANNER</Text>
        <View style={{ height: 110, borderRadius: 12, overflow: "hidden", backgroundColor: colors.surfaceTertiary }} testID="edit-banner-preview">
          {banner ? <Image source={{ uri: mediaUrl(banner) }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : null}
        </View>
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <Button testID="edit-banner-button" small variant="secondary" icon="image-outline" label={banner ? "Change banner" : "Upload banner"} loading={bannerBusy} onPress={pickBanner} />
          {banner ? <Button testID="edit-banner-remove" small variant="ghost" icon="trash-outline" label="Remove" onPress={() => setBanner(null)} /> : null}
        </View>
        <Text style={styles.label}>YOUR COLOR</Text>
        <ColorPicker testID="edit-color" value={color} onChange={setColor} />
        <Text style={styles.label}>NEWS IN YOUR FEED</Text>
        <NewsTopicChips testID="edit-news-topics" value={topics} onChange={setTopics} />
        <Text style={styles.hint}>{topics.length ? "Your feed shows mostly gaming and esports news, plus stories from these topics." : "Your feed shows gaming and esports news. Pick topics to mix in more."}</Text>
        <Text style={styles.label}>BADGE BESIDE YOUR NAME</Text>
        {owned.length ? (
          <View style={styles.wrap} testID="edit-badge-picker">
            {owned.map((b) => (
              <BadgePill key={b} id={b} testID={`edit-badge-${b}`} selected={badge === b} onPress={() => setBadge(badge === b ? null : b)} />
            ))}
          </View>
        ) : (
          <Text style={styles.hint} testID="edit-no-badges">You don't have any badges yet. Admins award badges like Pro Player, Streamer and Coach.</Text>
        )}
        <Button testID="edit-get-badges" small variant="ghost" icon="diamond-outline" label="Get exclusive badges" onPress={() => router.push("/store")} />
        <Text style={styles.label}>BIO</Text>
        <TextInput testID="edit-bio-input" value={bio} onChangeText={setBio} maxLength={200} multiline placeholder="Main, rank, vibe…" placeholderTextColor={colors.muted} style={styles.input} />
        <Text style={styles.label}>YOUR GAMES · SHAPES YOUR FOR YOU FEED</Text>
        <View style={styles.wrap}>
          {GAMES.map((g) => (
            <Chip key={g} testID={`edit-game-${g}`} label={g} selected={games.includes(g)} onPress={() => toggle(games, setGames, g)} />
          ))}
        </View>
        <Text style={styles.label}>PLATFORMS</Text>
        <View style={styles.wrap}>
          {PLATFORMS.map((p) => (
            <Chip key={p} testID={`edit-platform-${p}`} label={p} selected={platforms.includes(p)} onPress={() => toggle(platforms, setPlatforms, p)} />
          ))}
        </View>
        <View style={{ marginTop: spacing.xl }}>
          <Button testID="edit-save-button" label="Save" loading={busy} onPress={save} />
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  label: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1.5, color: c.muted, marginTop: spacing.md },
  input: { minHeight: 90, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, padding: spacing.lg, color: c.onSurface, fontFamily: fonts.body, fontSize: 15, textAlignVertical: "top" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  photoRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  hint: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.muted },
}));
