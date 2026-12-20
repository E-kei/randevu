import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@/src/components/Icon";

import { api, Post, User } from "@/src/api";
import { GAMES } from "@/src/games";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { PostCard } from "@/src/components/PostCard";
import { PressableScale } from "@/src/components/PressableScale";
import { Avatar, Chip, EmptyState } from "@/src/components/ui";
import { BadgeIcon } from "@/src/components/Badge";


type Results = { users: User[]; posts: Post[] };

export default function Search() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const [text, setText] = useState(params.q ?? "");
  const [term, setTerm] = useState((params.q ?? "").trim());
  const inputRef = useRef<any>(null);

  // Keep in sync when the desktop search box opens this screen with a new query.
  useEffect(() => {
    if (params.q !== undefined) {
      setText(params.q);
      setTerm(params.q.trim());
    }
  }, [params.q]);

  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const q = useQuery({
    queryKey: ["search", term],
    queryFn: () => api<Results>(`/search?q=${encodeURIComponent(term)}`),
    enabled: term.length >= 2,
    staleTime: 30000,
  });
  const games = term.length >= 1 ? GAMES.filter((g) => g.toLowerCase().includes(term.toLowerCase())) : [];
  const users = q.data?.users ?? [];
  const posts = q.data?.posts ?? [];
  const nothing = term.length >= 2 && !q.isFetching && q.isSuccess && !users.length && !posts.length && !games.length;

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <PressableScale testID="search-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </PressableScale>
        <View style={styles.box}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            ref={inputRef}
            testID="search-input"
            value={text}
            onChangeText={setText}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => setTerm(text.trim())}
            placeholder="Search players, posts, games"
            placeholderTextColor={colors.muted}
            style={styles.input}
          />
          {text ? (
            <Pressable testID="search-clear-button" onPress={() => { setText(""); setTerm(""); inputRef.current?.focus(); }} hitSlop={10} style={styles.clear}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <PressableScale testID="search-submit-button" onPress={() => setTerm(text.trim())} style={styles.goBtn}>
          <Ionicons name="search" size={20} color={colors.onBrandPrimary} />
        </PressableScale>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }} testID="search-results">
        {term.length < 2 ? (
          <View>
            <Text style={styles.section}>POPULAR GAMES</Text>
            <View style={styles.chips}>
              {GAMES.slice(0, 10).map((g) => (
                <Chip key={g} testID={`search-suggest-${g}`} icon="game-controller" label={g} onPress={() => setText(g)} />
              ))}
            </View>
            <Text style={styles.hint}>Type at least 2 letters to search gamertags, threads, clips and squads.</Text>
          </View>
        ) : null}

        {games.length ? (
          <>
            <Text style={styles.section}>GAMES</Text>
            <View style={styles.chips}>
              {games.map((g) => (
                <Chip key={g} testID={`search-game-${g}`} icon="game-controller" label={g} onPress={() => router.push({ pathname: "/game/[name]", params: { name: g } })} />
              ))}
            </View>
          </>
        ) : null}

        {q.isFetching && term.length >= 2 ? <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xl }} /> : null}

        {users.length ? (
          <>
            <Text style={styles.section}>PLAYERS</Text>
            {users.map((u) => (
              <Pressable key={u.id} testID={`search-user-${u.id}`} onPress={() => router.push(`/user/${u.id}`)} style={({ pressed }) => [styles.userRow, pressed && { backgroundColor: colors.surfaceSecondary }]}>
                <Avatar name={u.username} color={u.avatar_color} photo={u.avatar_path} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.userName} numberOfLines={1}>@{u.username} <BadgeIcon id={u.featured_badge} /></Text>
                  <Text style={styles.userSub} numberOfLines={1}>
                    {u.followers} followers{u.games.length ? ` · ${u.games.slice(0, 2).join(", ")}` : ""}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            ))}
          </>
        ) : null}

        {posts.length ? (
          <>
            <Text style={styles.section}>POSTS</Text>
            {posts.map((p, i) => (
              <PostCard key={p.id} post={p} index={i} />
            ))}
          </>
        ) : null}

        {nothing ? <EmptyState testID="search-empty" icon="search" title="No matches" text={`Nothing found for "${term}". Try a gamertag or a game name.`} /> : null}
        {q.isError ? <EmptyState testID="search-error" icon="cloud-offline" title="Search failed" text="Check your connection and try again." /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  box: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 46, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border },
  input: { flex: 1, height: "100%", color: c.onSurface, fontFamily: fonts.body, fontSize: 15, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}) },
  clear: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  goBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  section: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 2, color: c.brandPrimary, paddingHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, paddingHorizontal: spacing.lg },
  hint: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.muted, paddingHorizontal: spacing.lg, marginTop: spacing.xl },
  userRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, minHeight: 60 },
  userName: { fontFamily: fonts.bodySemi, fontSize: 15, color: c.onSurface },
  userSub: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
}));
