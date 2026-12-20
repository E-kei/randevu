import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";

import { api, Post } from "@/src/api";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Button } from "@/src/components/ui";

export function EditPostPanel({ post, onDone }: { post: Post; onDone: (p?: Post) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [title, setTitle] = useState(post.title);
  const [body, setBody] = useState(post.body);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const p = await api<Post>(`/posts/${post.id}`, { method: "PUT", body: { title, body } });
      toast("Post updated", { type: "success" });
      onDone(p);
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.wrap} testID="edit-post-panel">
      <Text style={styles.label}>EDIT POST</Text>
      <TextInput testID="edit-post-title" value={title} onChangeText={setTitle} maxLength={140} placeholder="Title" placeholderTextColor={colors.muted} style={styles.input} />
      <TextInput testID="edit-post-body" value={body} onChangeText={setBody} maxLength={5000} multiline placeholder="What's on your mind?" placeholderTextColor={colors.muted} style={[styles.input, { minHeight: 120 }]} />
      <View style={{ flexDirection: "row", gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Button testID="edit-post-cancel" small variant="ghost" label="Cancel" onPress={() => onDone()} />
        </View>
        <View style={{ flex: 1 }}>
          <Button testID="edit-post-save" small label="Save" loading={busy} onPress={save} />
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { padding: spacing.lg, gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: c.divider, backgroundColor: c.surfaceSecondary },
  label: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 2, color: c.brandPrimary },
  input: { borderRadius: radius.md, backgroundColor: c.surfaceTertiary, paddingHorizontal: spacing.lg, paddingVertical: 12, color: c.onSurface, fontFamily: fonts.body, fontSize: 15 },
}));
