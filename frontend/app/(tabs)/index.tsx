import React, { useState } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { useAuth } from "@/src/auth";
import { usesNativeTabs } from "@/src/navigation";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { FeedList } from "@/src/components/FeedList";
import { PressableScale } from "@/src/components/PressableScale";
import { Avatar, Button, Fab, Segmented } from "@/src/components/ui";

export default function Home() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const router = useRouter();
  const { user } = useAuth();
  const [sort, setSort] = useState("new");

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <View style={styles.topRow}>
          <Text style={styles.logo} testID="home-logo">
            LOBBY<Text style={{ color: colors.brandPrimary }}>LINK</Text>
          </Text>
          <View style={styles.topActions}>
            <PressableScale testID="home-lfg-button" onPress={() => router.push("/lfg")} style={styles.lfgBtn}>
              <Ionicons name="people" size={16} color={colors.onBrandSecondary} />
              <Text style={styles.lfgText}>LFG</Text>
            </PressableScale>
            {user ? (
              <PressableScale testID="home-profile-button" onPress={() => router.push(`/user/${user.id}`)}>
                <Avatar name={user.username} color={user.avatar_color} size={38} />
              </PressableScale>
            ) : null}
          </View>
        </View>
        <Segmented
          testID="feed-toggle"
          value={sort}
          onChange={setSort}
          options={[
            { key: "new", label: "Newest" },
            { key: "foryou", label: "For You" },
          ]}
        />
      </View>
      <FeedList
        key={sort}
        testID="home-feed"
        params={{ sort }}
        bottomPad={bottomChrome + 96}
        empty={
          sort === "foryou"
            ? {
                icon: "sparkles",
                title: "Tune your feed",
                text: "Follow players and pick your games. Posts that match land here first.",
                action: <Button testID="empty-pick-games-button" label="Pick games" variant="secondary" small onPress={() => router.push("/edit-profile")} />,
              }
            : { icon: "game-controller", title: "No new posts", text: "Be the first to drop something in the lobby." }
        }
      />
      <Fab testID="home-compose-fab" icon="add" label="Post" bottom={bottomChrome + spacing.lg} onPress={() => router.push("/compose")} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.md, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  logo: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface, letterSpacing: 1.5 },
  topActions: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  lfgBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: c.brandSecondary,
    borderWidth: 1,
    borderColor: c.brandPrimary,
  },
  lfgText: { fontFamily: fonts.display, fontSize: 15, letterSpacing: 1, color: c.onBrandSecondary },
}));
