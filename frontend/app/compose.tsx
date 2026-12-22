import React, { useState } from "react";
import { EmotePicker } from "@/src/components/EmotePicker";
import { ActivityIndicator, Linking, Switch, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import Animated, { FadeInDown, FadeIn } from "react-native-reanimated";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@/src/components/Icon";

import { api, BACKEND_URL, Category, getApiToken } from "@/src/api";
import { useAuth } from "@/src/auth";
import { CATEGORY_META, GAMES, PLATFORMS } from "@/src/games";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { uploadForm } from "@/src/utils/upload";
import { ClipPlayer } from "@/src/components/MediaView";
import { PressableScale } from "@/src/components/PressableScale";
import { Button, Chip, ChipRow, StackHeader } from "@/src/components/ui";

const CATS: Category[] = ["general", "forum", "highlight", "esports", "news", "lfg", "help"];
const PLACEHOLDER: Record<Category, string> = {
  general: "What's happening in your games?",
  forum: "Give the community some context…",
  highlight: "Describe the play",
  esports: "Match results, roster moves, hot takes…",
  news: "What's the story and why it matters",
  lfg: "Playstyle, schedule, vibes…",
  help: "Share the steps, or explain exactly where you're stuck",
};

export default function Compose() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const verified = !!user?.verified;
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ category?: string; game?: string; help_type?: string }>();
  const [helpType, setHelpType] = useState<"guide" | "stuck">(params.help_type === "guide" ? "guide" : "stuck");
  const [category, setCategory] = useState<Category>((CATS.includes(params.category as Category) ? params.category : "general") as Category);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [game, setGame] = useState(params.game ?? "");
  const [videoUrl, setVideoUrl] = useState("");
  const [media, setMedia] = useState<{ path: string; type: "image" | "video"; localUri: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [platform, setPlatform] = useState("PC");
  const [rank, setRank] = useState("");
  const [slots, setSlots] = useState(4);
  const [mic, setMic] = useState(true);
  const [busy, setBusy] = useState(false);

  const needsTitle = category !== "general";

  const pickMedia = async () => {
    const perm = await ImagePicker.getMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      if (!perm.canAskAgain) {
        toast("Allow photo access to share clips and screenshots", { type: "info", action: { label: "Open Settings", onPress: () => Linking.openSettings() } });
        return;
      }
      const req = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!req.granted) {
        toast(
          "Photo access lets you share clips from your phone",
          req.canAskAgain ? { type: "info" } : { type: "info", action: { label: "Open Settings", onPress: () => Linking.openSettings() } },
        );
        return;
      }
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: !verified ? ["images"] : category === "highlight" ? ["videos", "images"] : ["images", "videos"], quality: 0.8, videoMaxDuration: 180 });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    const isVideo = a.type === "video" || (a.mimeType ?? "").startsWith("video/");
    setUploading(true);
    try {
      const r = await uploadForm(`${BACKEND_URL}/api/upload`, {
        headers: { Authorization: `Bearer ${getApiToken()}` },
        files: { file: { uri: a.uri, name: a.fileName ?? (isVideo ? "clip.mp4" : "photo.jpg"), mimeType: a.mimeType ?? (isVideo ? "video/mp4" : "image/jpeg") } },
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((data as any).detail ?? "Upload failed");
      setMedia({ path: (data as any).path, type: (data as any).media_type, localUri: a.uri });
      setVideoUrl("");
    } catch (e: any) {
      toast(e.message ?? "Upload failed", { type: "error" });
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      await api("/posts", {
        method: "POST",
        body: {
          category,
          title,
          body,
          game,
          media_path: media?.path ?? null,
          media_type: media?.type ?? null,
          video_url: videoUrl.trim() || null,
          lfg: category === "lfg" ? { platform, rank, slots, mic } : null,
          help_type: category === "help" ? helpType : null,
        },
      });
      qc.invalidateQueries({ queryKey: ["posts"] });
      toast(category === "lfg" ? "Squad posted. Recruits incoming!" : "Posted to the lobby", { type: "success" });
      router.back();
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <StackHeader title="New post" right={<Button testID="compose-submit-button" small label="Post" loading={busy} disabled={uploading} onPress={submit} />} />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }}>
        <ChipRow testID="compose-category-row">
          {[category, ...CATS.filter((x) => x !== category)].map((c) => (
            <Chip key={c} testID={`compose-category-${c}`} label={CATEGORY_META[c].label} icon={CATEGORY_META[c].icon} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </ChipRow>

        <View style={styles.form}>
          {category === "help" && (
            <Animated.View entering={FadeIn} style={styles.wrap}>
              <Chip testID="compose-help-guide" icon="school" label="New player guide" selected={helpType === "guide"} onPress={() => setHelpType("guide")} />
              <Chip testID="compose-help-stuck" icon="help-buoy" label="I'm stuck" selected={helpType === "stuck"} onPress={() => setHelpType("stuck")} />
            </Animated.View>
          )}
          {needsTitle && (
            <Animated.View entering={FadeIn}>
              <TextInput
                testID="compose-title-input"
                value={title}
                onChangeText={setTitle}
                placeholder={category === "forum" ? "Thread title" : category === "lfg" ? "e.g. Need 2 for ranked grind" : category === "help" ? (helpType === "guide" ? "Guide title" : "What are you stuck on?") : "Headline"}
                placeholderTextColor={colors.muted}
                style={styles.titleInput}
                maxLength={140}
              />
            </Animated.View>
          )}
          <View style={{ alignSelf: "flex-start" }}><EmotePicker testID="compose-emote-button" onPick={(c) => setBody((t) => `${t}${t && !t.endsWith(" ") ? " " : ""}:${c}: `)} /></View>
          <TextInput
            testID="compose-body-input"
            value={body}
            onChangeText={setBody}
            placeholder={PLACEHOLDER[category]}
            placeholderTextColor={colors.muted}
            style={styles.bodyInput}
            multiline
            maxLength={5000}
          />

          <Text style={styles.label}>GAME</Text>
          <TextInput testID="compose-game-input" value={game} onChangeText={setGame} placeholder="Which game?" placeholderTextColor={colors.muted} style={styles.input} />
        </View>
        <ChipRow testID="compose-game-suggestions">
          {GAMES.map((g) => (
            <Chip key={g} testID={`compose-game-${g}`} label={g} selected={game === g} onPress={() => setGame(game === g ? "" : g)} />
          ))}
        </ChipRow>

        {category === "lfg" && (
          <Animated.View entering={FadeInDown} style={styles.form}>
            <Text style={styles.label}>PLATFORM</Text>
            <View style={styles.wrap}>
              {PLATFORMS.map((p) => (
                <Chip key={p} testID={`compose-platform-${p}`} label={p} selected={platform === p} onPress={() => setPlatform(p)} />
              ))}
            </View>
            <Text style={styles.label}>RANK RANGE</Text>
            <TextInput testID="compose-rank-input" value={rank} onChangeText={setRank} placeholder="e.g. Gold - Plat" placeholderTextColor={colors.muted} style={styles.input} />
            <View style={styles.row}>
              <View>
                <Text style={styles.label}>SQUAD SIZE</Text>
                <View style={styles.stepper}>
                  <PressableScale testID="compose-slots-minus" onPress={() => setSlots((s) => Math.max(2, s - 1))} style={styles.stepBtn}>
                    <Ionicons name="remove" size={20} color={colors.onSurface} />
                  </PressableScale>
                  <Text style={styles.stepNum} testID="compose-slots-value">
                    {slots}
                  </Text>
                  <PressableScale testID="compose-slots-plus" onPress={() => setSlots((s) => Math.min(20, s + 1))} style={styles.stepBtn}>
                    <Ionicons name="add" size={20} color={colors.onSurface} />
                  </PressableScale>
                </View>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={styles.label}>MIC REQUIRED</Text>
                <Switch testID="compose-mic-switch" value={mic} onValueChange={setMic} trackColor={{ true: colors.brandPrimary, false: colors.surfaceTertiary }} thumbColor={colors.onSurface} />
              </View>
            </View>
          </Animated.View>
        )}

        {category !== "lfg" && (
          <View style={styles.form}>
            <Text style={styles.label}>{category === "highlight" ? "ADD YOUR CLIP" : "MEDIA (OPTIONAL)"}</Text>
            {media ? (
              <Animated.View entering={FadeIn} style={styles.preview}>
                {media.type === "image" ? <Image source={{ uri: media.localUri }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <ClipPlayer uri={media.localUri} />}
                <PressableScale testID="compose-remove-media" onPress={() => setMedia(null)} style={styles.removeBtn}>
                  <Ionicons name="close" size={18} color={colors.onSurface} />
                </PressableScale>
              </Animated.View>
            ) : (
              <PressableScale testID="compose-upload-button" onPress={pickMedia} disabled={uploading} style={styles.upload}>
                {uploading ? <ActivityIndicator color={colors.brandPrimary} /> : <Ionicons name="cloud-upload" size={26} color={colors.brandPrimary} />}
                <Text style={styles.uploadText}>{uploading ? "Uploading…" : "Upload from phone"}</Text>
                <Text style={styles.uploadHint}>{verified ? "Video clips or screenshots" : "Screenshots (verify to add clips)"}</Text>
              </PressableScale>
            )}
            {!media && !verified && (
              <PressableScale testID="compose-verify-gate" onPress={() => router.push("/verify")} style={styles.gate}>
                <Ionicons name="shield-half" size={22} color={colors.brandPrimary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.gateTitle}>Verify to post links & videos</Text>
                  <Text style={styles.uploadHint}>Screenshots work now. Verify once with an email code to unlock clips and links.</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </PressableScale>
            )}
            {!media && verified && (
              <>
                <Text style={[styles.label, { textAlign: "center" }]}>OR PASTE A LINK</Text>
                <View style={styles.linkRow}>
                  <Ionicons name="link" size={18} color={colors.muted} />
                  <TextInput
                    testID="compose-video-url-input"
                    value={videoUrl}
                    onChangeText={setVideoUrl}
                    placeholder="YouTube or Twitch URL"
                    placeholderTextColor={colors.muted}
                    autoCapitalize="none"
                    keyboardType="url"
                    style={styles.linkInput}
                  />
                </View>
              </>
            )}
          </View>
        )}
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  form: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  titleInput: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: c.divider },
  bodyInput: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: c.onSurface, minHeight: 120, textAlignVertical: "top", paddingVertical: spacing.sm },
  label: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1.5, color: c.muted, marginTop: spacing.md },
  input: { height: 48, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.lg, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  stepper: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.xs },
  stepBtn: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  stepNum: { fontFamily: fonts.display, fontSize: 28, color: c.brandPrimary, minWidth: 32, textAlign: "center" },
  upload: { height: 140, borderRadius: radius.lg, borderWidth: 1, borderStyle: "dashed", borderColor: c.brandPrimary, backgroundColor: c.brandSecondary, alignItems: "center", justifyContent: "center", gap: 4 },
  uploadText: { fontFamily: fonts.display, fontSize: 17, color: c.onBrandSecondary, letterSpacing: 0.5 },
  uploadHint: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
  preview: { width: "100%", aspectRatio: 16 / 9, borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.surfaceTertiary },
  removeBtn: { position: "absolute", top: spacing.sm, right: spacing.sm, width: 36, height: 36, borderRadius: 18, backgroundColor: c.overlay, alignItems: "center", justifyContent: "center" },
  linkRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 48, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.lg },
  linkInput: { flex: 1, color: c.onSurface, fontFamily: fonts.body, fontSize: 15, height: 48 },
  gate: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.brandTertiary, marginTop: spacing.sm },
  gateTitle: { fontFamily: fonts.display, fontSize: 16, color: c.onSurface },
}));
