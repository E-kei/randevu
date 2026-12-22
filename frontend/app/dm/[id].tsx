import React, { useRef, useState } from "react";
import { EmotePicker } from "@/src/components/EmotePicker";
import { EmoteText, hasEmotes } from "@/src/components/EmoteText";
import { ActivityIndicator, FlatList, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@/src/components/Icon";

import { api, DmChat } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { ago } from "@/src/components/PostCard";
import { Avatar, Button, StackHeader } from "@/src/components/ui";

export default function DmScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const list = useRef<FlatList>(null);
  const q = useQuery({ queryKey: ["dm", id], queryFn: () => api<DmChat>(`/dms/${id}/messages`), refetchInterval: 3000 });

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      await api(`/dms/${id}/messages`, { method: "POST", body: { body } });
      setText("");
      await q.refetch();
      qc.invalidateQueries({ queryKey: ["dms"] });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setSending(false);
    }
  };

  if (q.isError) {
    return (
      <View style={styles.root}>
        <StackHeader title="Messages" />
        <View style={styles.center}>
          <Ionicons name="lock-closed" size={32} color={colors.brandPrimary} />
          <Text style={styles.empty} testID="dm-error">{(q.error as Error).message}</Text>
          <Button testID="dm-back-inbox" label="Back to messages" variant="secondary" small onPress={() => router.replace("/messages")} />
        </View>
      </View>
    );
  }

  const data = q.data;
  return (
    <View style={styles.root}>
      <StackHeader
        title={data?.other.username ?? "Messages"}
        right={
          data ? (
            <Pressable testID="dm-open-profile" onPress={() => router.push(`/user/${data.other.id}`)} style={styles.info}>
              <Avatar name={data.other.username} color={data.other.avatar_color} photo={data.other.avatar_path} size={32} />
            </Pressable>
          ) : undefined
        }
      />
      <KeyboardAvoidingView behavior="translate-with-padding" style={{ flex: 1 }}>
        {q.isLoading ? (
          <ActivityIndicator color={colors.brandPrimary} style={{ flex: 1 }} />
        ) : (
          <FlatList
            ref={list}
            testID="dm-messages"
            data={data?.messages ?? []}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, flexGrow: 1 }}
            onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={<Text style={styles.empty}>Say hi to {data?.other.username}. Keep it friendly.</Text>}
            renderItem={({ item }) => {
              const mine = item.author_id === user?.id;
              return (
                <View style={[styles.msgRow, mine && { justifyContent: "flex-end" }]} testID={`dm-message-${item.id}`}>
                  <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                    <EmoteText text={item.body} urls={item.emote_urls} style={[styles.msgText, mine && { color: colors.onBrandPrimary }]} />
                    <Text style={[styles.msgTime, mine && { color: colors.onBrandPrimary }]}>{ago(item.created_at)}</Text>
                  </View>
                </View>
              );
            }}
          />
        )}
        {data?.can_send ? (
          <View style={[styles.inputBar, { paddingBottom: Platform.OS === "web" ? spacing.md : insets.bottom + spacing.sm }]}>
<EmotePicker testID="dm-emote-button" onPick={(c) => setText((t) => `${t}${t && !t.endsWith(" ") ? " " : ""}:${c}: `)} />
            <TextInput
              testID="dm-input"
              value={text}
              onChangeText={setText}
              placeholder={`Message ${data.other.username}…`}
              placeholderTextColor={colors.muted}
              style={styles.input}
              multiline
              maxLength={1000}
              onKeyPress={(e: any) => {
                if (Platform.OS === "web" && e.nativeEvent.key === "Enter" && !e.nativeEvent.shiftKey) {
                  e.preventDefault?.();
                  send();
                }
              }}
            />
            <Pressable testID="dm-send" onPress={send} disabled={sending || !text.trim()} style={[styles.send, (!text.trim() || sending) && { opacity: 0.4 }]}>
              {sending ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Ionicons name="arrow-up" size={20} color={colors.onBrandPrimary} />}
            </Pressable>
          </View>
        ) : data ? (
          <Text style={[styles.empty, { padding: spacing.lg }]} testID="dm-cannot-send">You can't message this player.</Text>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.xxl },
  info: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  empty: { fontFamily: fonts.body, color: c.muted, textAlign: "center", marginTop: spacing.xxl, paddingHorizontal: spacing.xl },
  msgRow: { flexDirection: "row", alignItems: "flex-end" },
  bubble: { maxWidth: "78%", paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.lg },
  mine: { backgroundColor: c.brandPrimary, borderBottomRightRadius: radius.sm },
  theirs: { backgroundColor: c.surfaceTertiary, borderBottomLeftRadius: radius.sm },
  msgText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: c.onSurface },
  msgTime: { fontFamily: fonts.body, fontSize: 10, color: c.muted, alignSelf: "flex-end", marginTop: 2, opacity: 0.7 },
  inputBar: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary, paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 12, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
}));
