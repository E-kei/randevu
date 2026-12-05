import React, { useState } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { api, Comment, Post } from "@/src/api";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";

/** Inline reply box shown under a feed card. */
export function QuickReply({ post, onSent }: { post: Post; onSent: (c: Comment) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    try {
      const c = await api<Comment>(`/posts/${post.id}/comments`, { method: "POST", body: { body } });
      setText("");
      onSent(c);
      qc.invalidateQueries({ queryKey: ["comments", post.id] });
      qc.invalidateQueries({ queryKey: ["post", post.id] });
      toast("Reply posted", { type: "success" });
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={styles.row}>
      <TextInput
        testID={`quick-reply-input-${post.id}`}
        value={text}
        onChangeText={setText}
        placeholder={`Reply to @${post.author.username}…`}
        placeholderTextColor={colors.muted}
        style={styles.input}
        autoFocus
        multiline
        maxLength={1000}
      />
      <Pressable testID={`quick-reply-send-${post.id}`} onPress={send} disabled={busy || !text.trim()} style={[styles.send, (!text.trim() || busy) && { opacity: 0.4 }]}>
        {busy ? (
          <ActivityIndicator color={colors.onBrandPrimary} />
        ) : (
          <Animated.View entering={FadeIn}>
            <Ionicons name="arrow-up" size={18} color={colors.onBrandPrimary} />
          </Animated.View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, marginTop: spacing.md },
  input: { flex: 1, minHeight: 44, maxHeight: 100, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.md, paddingTop: 11, paddingBottom: 11, color: c.onSurface, fontFamily: fonts.body, fontSize: 14 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
}));

export function LatestComment({ username, body }: { username: string; body: string }) {
  const styles = useLatestStyles();
  return (
    <View style={styles.box}>
      <Animated.Text entering={FadeIn} style={styles.text} numberOfLines={2}>
        <Animated.Text style={styles.user}>@{username} </Animated.Text>
        {body}
      </Animated.Text>
    </View>
  );
}

const useLatestStyles = makeStyles((c) => ({
  box: { marginTop: spacing.md, paddingLeft: spacing.md, borderLeftWidth: 2, borderLeftColor: c.brandTertiary },
  text: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: c.onSurfaceTertiary },
  user: { fontFamily: fonts.bodySemi, color: c.onSurface },
}));
