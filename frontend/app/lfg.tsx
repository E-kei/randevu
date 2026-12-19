import React, { useState } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GAMES } from "@/src/games";
import { fonts, images, makeStyles, spacing, useTheme } from "@/src/theme";
import { sz } from "@/src/scale";
import { FeedList } from "@/src/components/FeedList";
import { Chip, ChipRow, Fab, StackHeader } from "@/src/components/ui";
import { TypewriterText } from "@/src/components/TypewriterText";
import { PressableScale } from "@/src/components/PressableScale";
import { Ionicons } from "@/src/components/Icon";

export default function LfgScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [game, setGame] = useState("");

  return (
    <View style={styles.root}>
      <View style={styles.sticky}>
        <StackHeader
          title="Looking For Gamer"
          right={
            <PressableScale testID="lfg-my-squads-button" onPress={() => router.push("/squads")} style={{ width: sz(44), height: sz(44), alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="chatbubbles-outline" size={22} color={colors.brandPrimary} />
            </PressableScale>
          }
        />
        <ChipRow testID="lfg-game-filter">
          <Chip testID="lfg-filter-all" label="All games" selected={!game} onPress={() => setGame("")} />
          {GAMES.map((g) => (
            <Chip key={g} testID={`lfg-filter-${g}`} label={g} selected={game === g} onPress={() => setGame(g)} />
          ))}
        </ChipRow>
      </View>
      <FeedList
        key={game}
        testID="lfg-list"
        params={{ category: "lfg", ...(game ? { game } : {}) }}
        bottomPad={insets.bottom + 96}
        header={
          <View style={styles.banner}>
            <Image source={{ uri: images.esportsCard }} style={styles.fill} contentFit="cover" />
            <LinearGradient colors={[colors.scrimClear, colors.scrim]} style={styles.fill} />
            <Text style={styles.bannerTitle}>SQUAD UP</Text>
            <TypewriterText text="Find teammates who match your game, platform and rank. One tap to join." style={styles.bannerText} />
          </View>
        }
        empty={{ icon: "radio", title: "No squads found", text: "No gamers matching this filter yet. Post your own squad and let them come to you." }}
      />
      <Fab testID="lfg-create-fab" icon="person-add" label="Find squad" bottom={insets.bottom + spacing.lg} onPress={() => router.push({ pathname: "/compose", params: { category: "lfg", game } })} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  sticky: { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider },
  banner: { height: 150, marginHorizontal: spacing.lg, marginBottom: spacing.md, borderRadius: 12, overflow: "hidden", justifyContent: "flex-end", padding: spacing.lg },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  bannerTitle: { fontFamily: fonts.display, fontSize: 28, color: c.brandPrimary, letterSpacing: 1.5 },
  bannerText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.onSurface },
}));
