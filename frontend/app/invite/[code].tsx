import React, { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import { Ionicons } from "@/src/components/Icon";

import { api, Post, requireLogin } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { useToast } from "@/src/toast";
import { Avatar, Button, StackHeader, Tag } from "@/src/components/ui";

export default function Invite() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { user, loading } = useAuth();
  const { code } = useLocalSearchParams<{ code: string }>();
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["invite", code, user?.id ?? ""], queryFn: () => api<Post>(`/invites/${code}`), enabled: !loading });

  // Visitors can see the invite; joining asks them to sign in and brings them back here.
  const join = async () => {
    if (!requireLogin()) return;
    setBusy(true);
    try {
      await api<Post>(`/invites/${code}/join`, { method: "POST" });
      qc.invalidateQueries({ queryKey: ["squads"] });
      qc.invalidateQueries({ queryKey: ["posts"] });
      toast("You're in! Say hi to your squad", { type: "success" });
      router.replace(`/squad/${q.data!.id}`);
    } catch (e: any) {
      toast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };

  const p = q.data;
  const member = p?.lfg?.is_joined || p?.author.id === user?.id;

  return (
    <View style={styles.root}>
      <StackHeader title="Squad invite" />
      <View style={styles.body}>
        {q.isLoading ? (
          <ActivityIndicator color={colors.brandPrimary} />
        ) : !p ? (
          <View style={{ alignItems: "center", gap: spacing.md }}>
            <Ionicons name="unlink" size={36} color={colors.error} />
            <Text style={styles.title} testID="invite-invalid">
              Invite not found
            </Text>
            <Text style={styles.sub}>{(q.error as Error)?.message ?? "This invite link is invalid."}</Text>
            <Button testID="invite-browse-lfg" label="Browse squads" variant="secondary" onPress={() => router.replace("/lfg")} />
          </View>
        ) : (
          <Animated.View entering={FadeInDown.springify().damping(18)} style={styles.card}>
            <Animated.View entering={ZoomIn.springify()} style={styles.icon}>
              <Ionicons name="people" size={34} color={colors.brandPrimary} />
            </Animated.View>
            <Text style={styles.kicker}>{p.game.toUpperCase()}</Text>
            <Text style={styles.title} testID="invite-title">
              {p.title || "Squad"}
            </Text>
            <View style={styles.leader}>
              <Avatar name={p.author.username} color={p.author.avatar_color} photo={p.author.avatar_path} size={28} />
              <Text style={styles.sub}>@{p.author.username} {user ? "invited you" : "is looking for players"}</Text>
            </View>
            <View style={styles.tags}>
              <Tag label={p.lfg!.platform.toUpperCase()} icon="game-controller" />
              {p.lfg!.rank ? <Tag label={p.lfg!.rank.toUpperCase()} icon="medal" /> : null}
              <Tag label={`${p.lfg!.joined_count}/${p.lfg!.slots} FILLED`} icon="person" />
            </View>
            {member ? (
              <Button testID="invite-open-chat" label="Open squad chat" icon="chatbubbles" onPress={() => router.replace(`/squad/${p.id}`)} />
            ) : (
              <Button testID="invite-join-button" label={p.lfg!.joined_count >= p.lfg!.slots ? "Squad is full" : user ? "Join squad" : "Sign in to join"} disabled={p.lfg!.joined_count >= p.lfg!.slots} loading={busy} onPress={join} />
            )}
          </Animated.View>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  body: { flex: 1, justifyContent: "center", padding: spacing.xl },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.xl, gap: spacing.md, alignItems: "center" },
  icon: { width: 72, height: 72, borderRadius: 36, backgroundColor: c.brandSecondary, borderWidth: 1, borderColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  kicker: { fontFamily: fonts.display, fontSize: 13, letterSpacing: 2, color: c.brandPrimary },
  title: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface, textAlign: "center" },
  sub: { fontFamily: fonts.body, fontSize: 14, color: c.muted, textAlign: "center" },
  leader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, justifyContent: "center" },
}));
