import React, { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { usesNativeTabs } from "@/src/navigation";
import { GAMES } from "@/src/games";
import { makeStyles, spacing } from "@/src/theme";
import { FeedList } from "@/src/components/FeedList";
import { Chip, ChipRow, Fab, ScreenHeader } from "@/src/components/ui";

export default function Forum() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const router = useRouter();
  const [game, setGame] = useState("");
  const params: Record<string, string> = { category: "forum", ...(game ? { game } : {}) };

  return (
    <View style={styles.root}>
      <View style={styles.sticky}>
        <ScreenHeader kicker="DISCUSS" title="Forum" />
        <ChipRow testID="forum-game-filter">
          <Chip testID="forum-filter-all" label="All games" selected={!game} onPress={() => setGame("")} />
          {GAMES.map((g) => (
            <Chip key={g} testID={`forum-filter-${g}`} label={g} selected={game === g} onPress={() => setGame(g)} />
          ))}
        </ChipRow>
      </View>
      <FeedList
        key={game}
        testID="forum-list"
        variant="thread"
        params={params}
        bottomPad={bottomChrome + 96}
        empty={{ icon: "chatbubbles", title: "Start a conversation", text: "No threads here yet. Ask a question, share a strat, or start a debate." }}
      />
      <Fab testID="forum-new-thread-fab" icon="create" label="Thread" bottom={bottomChrome + spacing.lg} onPress={() => router.push({ pathname: "/compose", params: { category: "forum" } })} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  sticky: { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider },
}));
