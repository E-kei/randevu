import React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { usesNativeTabs } from "@/src/navigation";
import { makeStyles, spacing } from "@/src/theme";
import { FeedList } from "@/src/components/FeedList";
import { Fab, ScreenHeader } from "@/src/components/ui";

export default function Clips() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const router = useRouter();

  return (
    <View style={styles.root}>
      <ScreenHeader kicker="HIGHLIGHTS" title="Clips" />
      <FeedList
        testID="clips-list"
        params={{ category: "highlight" }}
        bottomPad={bottomChrome + 96}
        empty={{ icon: "videocam", title: "No clips yet", text: "Upload your first clutch moment or paste a YouTube or Twitch link." }}
      />
      <Fab testID="clips-upload-fab" icon="cloud-upload" label="Clip" bottom={bottomChrome + spacing.lg} onPress={() => router.push({ pathname: "/compose", params: { category: "highlight" } })} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
}));
