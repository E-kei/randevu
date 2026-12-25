import React from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import Animated, { SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { Ionicons } from "@/src/components/Icon";
import { useTheme } from "@/src/theme";
import { PULL_THRESHOLD } from "@/src/usePullToRefresh";

// Spinner that slides down from the top of a feed while pulling / refreshing (web).
export function PullIndicator({ pull, spinning }: { pull: SharedValue<number>; spinning: boolean }) {
  const { colors } = useTheme();
  const wrap = useAnimatedStyle(() => ({
    opacity: Math.min(pull.value / (PULL_THRESHOLD * 0.6), 1),
    transform: [{ translateY: pull.value - 44 }],
  }));
  const arrow = useAnimatedStyle(() => ({ transform: [{ rotate: `${pull.value >= PULL_THRESHOLD ? 180 : (pull.value / PULL_THRESHOLD) * 180}deg` }] }));
  if (Platform.OS !== "web") return null;
  return (
    <Animated.View pointerEvents="none" testID="pull-refresh-indicator" style={[{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center", zIndex: 20 }, wrap]}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" }}>
        {spinning ? (
          <ActivityIndicator testID="pull-refresh-spinner" size="small" color={colors.brandPrimary} />
        ) : (
          <Animated.View style={arrow}>
            <Ionicons name="arrow-down" size={20} color={colors.brandPrimary} />
          </Animated.View>
        )}
      </View>
    </Animated.View>
  );
}
