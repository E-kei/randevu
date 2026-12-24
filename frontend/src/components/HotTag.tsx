import React, { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";
import { Ionicons } from "@/src/components/Icon";
import { fonts } from "@/src/theme";

// "HOT" pill with a light sweep that shines across it every couple of seconds.
export function HotTag({ testID }: { testID?: string }) {
  const x = useSharedValue(-30);
  useEffect(() => {
    x.value = withRepeat(withDelay(900, withTiming(80, { duration: 900, easing: Easing.inOut(Easing.quad) })), -1);
  }, [x]);
  const shine = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { skewX: "-20deg" }] }));
  return (
    <View testID={testID} style={{ flexDirection: "row", alignItems: "center", gap: 3, height: 22, paddingHorizontal: 8, borderRadius: 11, backgroundColor: "#FF5A1F", overflow: "hidden" }}>
      <Ionicons name="flame" size={12} color="#fff" />
      <Text style={{ color: "#fff", fontFamily: fonts.display, fontSize: 12, letterSpacing: 1 }}>HOT</Text>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", top: -4, bottom: -4, width: 14, backgroundColor: "rgba(255,255,255,0.55)" }, shine]} />
    </View>
  );
}
