import React, { useState } from "react";
import { Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GAMES } from "@/src/games";
import { fonts, images, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { FeedList } from "@/src/components/FeedList";
import { TypewriterText } from "@/src/components/TypewriterText";
import { Chip, ChipRow, Fab, Segmented, StackHeader } from "@/src/components/ui";

export default function HelpHub() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ game?: string; type?: string }>();
  const [type, setType] = useState(params.type === "stuck" ? "stuck" : "guide");
  const [game, setGame] = useState(params.game ?? "");

  return (
    <View style={styles.root}>
      <View style={styles.sticky}>
        <StackHeader title="Help Hub" />
        <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
          <Segmented
            testID="help-type-toggle"
            value={type}
            onChange={setType}
            options={[
              { key: "guide", label: "New player guides" },
              { key: "stuck", label: "I'm stuck" },
            ]}
          />
        </View>
        <ChipRow testID="help-game-filter">
          <Chip testID="help-filter-all" label="All games" selected={!game} onPress={() => setGame("")} />
          {GAMES.map((g) => (
            <Chip key={g} testID={`help-filter-${g}`} label={g} selected={game === g} onPress={() => setGame(g)} />
          ))}
        </ChipRow>
      </View>
      <FeedList
        key={`${type}-${game}`}
        testID="help-list"
        params={{ category: "help", help_type: type, sort: "top", ...(game ? { game } : {}) }}
        bottomPad={insets.bottom + 96}
        header={
          <View style={styles.banner}>
            <Image source={{ uri: images.retroCover }} style={styles.fill} contentFit="cover" />
            <LinearGradient colors={[colors.scrimClear, colors.scrim]} style={styles.fill} />
            <Text style={styles.bannerTitle}>{type === "guide" ? "START HERE" : "GET UNSTUCK"}</Text>
            <TypewriterText
              key={type}
              text={type === "guide" ? "Brand new to a game? Veterans share the basics so your first hours feel great." : "Hit a wall? Describe where you're stuck and the community will help you push through."}
              style={styles.bannerText}
            />
          </View>
        }
        empty={{
          icon: type === "guide" ? "school" : "help-buoy",
          title: type === "guide" ? "No guides yet" : "No one is stuck here",
          text: type === "guide" ? "Know this game well? Write the guide you wish you had on day one." : "Ask your question and get tips from players who have been there.",
        }}
      />
      <Fab
        testID="help-create-fab"
        icon={type === "guide" ? "school" : "help-buoy"}
        label={type === "guide" ? "Write guide" : "Ask for help"}
        bottom={insets.bottom + spacing.lg}
        onPress={() => router.push({ pathname: "/compose", params: { category: "help", help_type: type, game } })}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  sticky: { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider },
  banner: { height: 140, marginHorizontal: spacing.lg, marginBottom: spacing.md, borderRadius: radius.lg, overflow: "hidden", justifyContent: "flex-end", padding: spacing.lg },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  bannerTitle: { fontFamily: fonts.display, fontSize: 26, color: c.brandPrimary, letterSpacing: 1.5 },
  bannerText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.onSurface },
}));
