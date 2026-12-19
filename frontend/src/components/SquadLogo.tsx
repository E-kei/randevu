import React from "react";
import { View } from "react-native";
import { Image } from "expo-image";

import { mediaUrl } from "@/src/api";
import { radius, useTheme } from "@/src/theme";
import { useScale } from "@/src/scale";
import { Ionicons } from "@/src/components/Icon";

// Squad logo uploaded by the squad leader, or a default people icon.
export function SquadLogo({ path, size: base = 48, testID }: { path?: string | null; size?: number; testID?: string }) {
  const { colors } = useTheme();
  const size = base * useScale();
  const shape = { width: size, height: size, borderRadius: radius.md, backgroundColor: colors.brandSecondary };
  if (path) {
    return <Image testID={testID ?? "squad-logo"} source={{ uri: mediaUrl(path) }} style={shape} contentFit="cover" transition={200} cachePolicy="memory-disk" accessibilityLabel="Squad logo" />;
  }
  return (
    <View testID={testID ?? "squad-logo"} style={[shape, { alignItems: "center", justifyContent: "center" }]}>
      <Ionicons name="people" size={base * 0.46} color={colors.brandPrimary} />
    </View>
  );
}
