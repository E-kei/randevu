import React, { useRef, useState } from "react";
import { EmotePicker } from "@/src/components/EmotePicker";
import { EmoteText, hasEmotes } from "@/src/components/EmoteText";
import { ActivityIndicator, FlatList, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import Animated, { FadeInDown } from "react-native-reanimated";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@/src/components/Icon";

import { api, SquadChat } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { ago } from "@/src/components/PostCard";
import { Avatar, Button, StackHeader } from "@/src/components/ui";
import { BadgeIcon } from "@/src/components/Badge";
import { SquadLogo } from "@/src/components/SquadLogo";
import { pickAndUploadSquareImage } from "@/src/pickImage";

export default function SquadChatScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const list = useRef<FlatList>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const q = useQuery({ queryKey: ["squad-chat", id], queryFn: () => api<SquadChat>(`/squads/${id}/messages`), refetchInterval: 3000 });

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      await api(`/squads/${id}/messages`, { method: "POST", body: { body } });
      setText("");
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      await q.refetch();
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setSending(false);
    }
  };

  const changeLogo = async () => {
    setLogoBusy(true);
    try {
      const path = await pickAndUploadSquareImage(toast, "Allow photo access to set a squad logo");
      if (!path) return;
      await api(`/squads/${id}/logo`, { method: "PUT", body: { path } });
      await q.refetch();
      toast("Squad logo updated", { type: "success" });
    } catch (e: any) {
      toast(e.message ?? "Upload failed", { type: "error" });
    } finally {
      setLogoBusy(false);
    }
  };

  if (q.isError) {
    return (
      <View style={styles.root}>
        <StackHeader title="Squad chat" />
        <View style={styles.center}>
          <Ionicons name="lock-closed" size={32} color={colors.brandPrimary} />
          <Text style={styles.locked} testID="squad-chat-locked">
            {(q.error as Error).message}
          </Text>
          <Button testID="squad-chat-view-post" label="View squad" variant="secondary" small onPress={() => router.replace(`/post/${id}`)} />
        </View>
      </View>
    );
  }

  const data = q.data;
  return (
    <View style={styles.root}>
      <StackHeader title={data?.title ?? "Squad chat"} right={<Pressable testID="squad-chat-info" onPress={() => router.push(`/post/${id}`)} style={styles.info}><Ionicons name="information-circle-outline" size={22} color={colors.onSurface} /></Pressable>} />
      {data ? (
        <View style={styles.logoBar}>
          <Pressable testID="squad-logo-button" disabled={data.leader_id !== user?.id || logoBusy} onPress={changeLogo} style={styles.logoPress}>
            <SquadLogo path={data.logo_path} size={48} />
            {data.leader_id === user?.id ? (
              <View style={styles.logoEdit}>
                {logoBusy ? <ActivityIndicator size="small" color={colors.onBrandPrimary} /> : <Ionicons name="camera" size={12} color={colors.onBrandPrimary} />}
              </View>
            ) : null}
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.logoTitle} numberOfLines={1}>{data.title}</Text>
            <Text style={styles.logoSub}>{data.leader_id === user?.id ? (data.logo_path ? "Tap the logo to change it" : "Tap to add a squad logo") : `${data.members.length} members`}</Text>
          </View>
        </View>
      ) : null}
      {data ? (
        <View style={styles.members} testID="squad-members">
          {data.members.map((m) => (
            <Pressable key={m.id} onPress={() => router.push(`/user/${m.id}`)} style={styles.member}>
              <Avatar name={m.username} color={m.avatar_color} photo={m.avatar_path} size={32} />
              <Text style={styles.memberName} numberOfLines={1}>
                {m.id === data.leader_id ? "★ " : ""}
                {m.username}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <KeyboardAvoidingView behavior="translate-with-padding" style={{ flex: 1 }}>
        {q.isLoading ? (
          <ActivityIndicator color={colors.brandPrimary} style={{ flex: 1 }} />
        ) : (
          <FlatList
            ref={list}
            testID="squad-messages"
            data={data?.messages ?? []}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, flexGrow: 1 }}
            onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
            ListEmptyComponent={<Text style={styles.empty}>Plan your next session. Drop a time, a mode, and your main.</Text>}
            renderItem={({ item }) => {
              const mine = item.author_id === user?.id;
              return (
                <Animated.View entering={FadeInDown.springify().damping(18)} style={[styles.msgRow, mine && { justifyContent: "flex-end" }]} testID={`squad-message-${item.id}`}>
                  {!mine ? <Avatar name={item.author.username} color={item.author.avatar_color} photo={item.author.avatar_path} size={28} /> : null}
                  <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                    {!mine ? <Text style={styles.msgAuthor}>{item.author.username} <BadgeIcon id={item.author.badge} size={11} /></Text> : null}
                    <EmoteText text={item.body} urls={item.emote_urls} style={[styles.msgText, mine && { color: colors.onBrandPrimary }]} />
                    <Text style={[styles.msgTime, mine && { color: colors.onBrandPrimary }]}>{ago(item.created_at)}</Text>
                  </View>
                </Animated.View>
              );
            }}
          />
        )}
        {data ? (
        <View style={[styles.inputBar, { paddingBottom: Platform.OS === "web" ? spacing.md : insets.bottom + spacing.sm }]}>
<EmotePicker testID="squad-emote-button" onPick={(c) => setText((t) => `${t}${t && !t.endsWith(" ") ? " " : ""}:${c}: `)} />
          <TextInput
            testID="squad-message-input"
            value={text}
            onChangeText={setText}
            placeholder="Message your squad…"
            placeholderTextColor={colors.muted}
            style={styles.input}
            multiline
            maxLength={1000}
          />
          <Pressable testID="squad-message-send" onPress={send} disabled={sending || !text.trim()} style={[styles.send, (!text.trim() || sending) && { opacity: 0.4 }]}>
            {sending ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Ionicons name="arrow-up" size={20} color={colors.onBrandPrimary} />}
          </Pressable>
        </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.xxl },
  locked: { fontFamily: fonts.bodyMedium, color: c.onSurfaceSecondary, textAlign: "center" },
  info: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  logoBar: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  logoPress: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  logoEdit: { position: "absolute", right: 0, bottom: 0, width: 22, height: 22, borderRadius: 11, backgroundColor: c.brandPrimary, borderWidth: 2, borderColor: c.surface, alignItems: "center", justifyContent: "center" },
  logoTitle: { fontFamily: fonts.display, fontSize: 18, color: c.onSurface },
  logoSub: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
  members: { flexDirection: "row", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: c.divider },
  member: { alignItems: "center", gap: 2, width: 56 },
  memberName: { fontFamily: fonts.body, fontSize: 11, color: c.muted },
  empty: { fontFamily: fonts.body, color: c.muted, textAlign: "center", marginTop: spacing.xxl, paddingHorizontal: spacing.xl },
  msgRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm },
  bubble: { maxWidth: "78%", paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.lg },
  mine: { backgroundColor: c.brandPrimary, borderBottomRightRadius: radius.sm },
  theirs: { backgroundColor: c.surfaceTertiary, borderBottomLeftRadius: radius.sm },
  msgAuthor: { fontFamily: fonts.display, fontSize: 12, color: c.brandPrimary, letterSpacing: 0.5 },
  msgText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: c.onSurface },
  msgTime: { fontFamily: fonts.body, fontSize: 10, color: c.muted, alignSelf: "flex-end", marginTop: 2, opacity: 0.7 },
  inputBar: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary, paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 12, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
}));
