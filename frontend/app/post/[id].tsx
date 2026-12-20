import React, { useState } from "react";
import { ActivityIndicator, FlatList, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Animated, { FadeInDown } from "react-native-reanimated";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@/src/components/Icon";

import { api, Comment, Post } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { ago, PostCard } from "@/src/components/PostCard";
import { Avatar, StackHeader } from "@/src/components/ui";
import { BadgeIcon } from "@/src/components/Badge";

import { TypewriterText } from "@/src/components/TypewriterText";

export default function PostDetail() {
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
  const [confirmDelete, setConfirmDelete] = useState(false);

  const post = useQuery({ queryKey: ["post", id], queryFn: () => api<Post>(`/posts/${id}`) });
  const comments = useQuery({ queryKey: ["comments", id], queryFn: () => api<Comment[]>(`/posts/${id}/comments`) });

  const send = async () => {
    if (!text.trim()) return;
    setSending(true);
    try {
      await api(`/posts/${id}/comments`, { method: "POST", body: { body: text } });
      setText("");
      await Promise.all([comments.refetch(), post.refetch()]);
      qc.invalidateQueries({ queryKey: ["posts"] });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setSending(false);
    }
  };

  const remove = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3000);
      return;
    }
    try {
      await api(`/posts/${id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["posts"] });
      toast("Post deleted", { type: "success" });
      router.back();
    } catch (e: any) {
      toast(e.message, { type: "error" });
    }
  };

  const canDelete = post.data && (post.data.author.id === user?.id || user?.role === "admin");

  return (
    <View style={styles.root}>
      <StackHeader
        title={post.data?.category === "forum" ? "Thread" : "Post"}
        right={
          canDelete ? (
            <Pressable testID="post-delete-button" onPress={remove} style={styles.delete} hitSlop={6}>
              <Ionicons name="trash-outline" size={18} color={colors.error} />
              {confirmDelete ? <Text style={styles.deleteText}>Confirm</Text> : null}
            </Pressable>
          ) : null
        }
      />
      <KeyboardAvoidingView behavior="translate-with-padding" style={{ flex: 1 }}>
        {post.isLoading ? (
          <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xxl }} />
        ) : post.isError || !post.data ? (
          <Text style={styles.error} testID="post-error">
            This post is gone or unavailable.
          </Text>
        ) : (
          <FlatList
            testID="comments-list"
            data={comments.data ?? []}
            keyExtractor={(c) => c.id}
            ListHeaderComponent={
              <View>
                <PostCard post={post.data} full />
                <Text style={styles.section}>
                  {post.data.comment_count} {post.data.category === "forum" ? "REPLIES" : "COMMENTS"}
                </Text>
              </View>
            }
            ListEmptyComponent={comments.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : <Text style={styles.emptyText}>No replies yet. Start it off.</Text>}
            renderItem={({ item, index }) => (
              <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 50)} style={styles.comment} testID={`comment-${item.id}`}>
                <Pressable onPress={() => router.push(`/user/${item.author.id}`)}>
                  <Avatar name={item.author.username} color={item.author.avatar_color} photo={item.author.avatar_path} size={32} />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cAuthor}>
                    @{item.author.username} <BadgeIcon id={item.author.badge} size={12} /> <Text style={styles.cTime}>· {ago(item.created_at)}</Text>
                  </Text>
                  <TypewriterText id={item.id} text={item.body} style={styles.cBody} />
                </View>
              </Animated.View>
            )}
            contentContainerStyle={{ paddingBottom: spacing.lg }}
          />
        )}
        <View style={[styles.inputBar, { paddingBottom: Platform.OS === "web" ? spacing.md : insets.bottom + spacing.sm }]}>
          <TextInput
            testID="comment-input"
            value={text}
            onChangeText={setText}
            placeholder="Add a reply…"
            placeholderTextColor={colors.muted}
            style={styles.input}
            multiline
            maxLength={1000}
          />
          <Pressable testID="comment-send-button" onPress={send} disabled={sending || !text.trim()} style={[styles.send, (!text.trim() || sending) && { opacity: 0.4 }]}>
            {sending ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Ionicons name="arrow-up" size={20} color={colors.onBrandPrimary} />}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  section: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 2, color: c.brandPrimary, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm },
  comment: { flexDirection: "row", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  cAuthor: { fontFamily: fonts.bodySemi, fontSize: 13, color: c.onSurface },
  cTime: { fontFamily: fonts.body, color: c.muted },
  cBody: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: c.onSurfaceSecondary, marginTop: 2 },
  emptyText: { fontFamily: fonts.body, color: c.muted, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  error: { fontFamily: fonts.bodyMedium, color: c.error, textAlign: "center", marginTop: spacing.xxl },
  inputBar: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary, paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 12, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  delete: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: spacing.sm },
  deleteText: { fontFamily: fonts.display, color: c.error, fontSize: 14 },
}));
