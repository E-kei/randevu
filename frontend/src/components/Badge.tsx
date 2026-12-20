import React from "react";
import { Pressable, Text, View } from "react-native";

import { getBadge } from "@/src/badges";
import { fonts, makeStyles, radius, spacing } from "@/src/theme";
import { Ionicons } from "@/src/components/Icon";

// Small coloured icon shown right after a username.
export function BadgeIcon({ id, size = 14, testID }: { id?: string | null; size?: number; testID?: string }) {
  const b = getBadge(id);
  if (!b) return null;
  return <Ionicons testID={testID} name={b.icon as any} size={size} color={b.color} accessibilityLabel={b.label} />;
}

// Pill with icon + label, used on profiles and pickers.
export function BadgePill({ id, selected, onPress, dim, testID }: { id: string; selected?: boolean; onPress?: () => void; dim?: boolean; testID?: string }) {
  const styles = useStyles();
  const b = getBadge(id);
  if (!b) return null;
  const body = (
    <View style={[styles.pill, { borderColor: selected ? b.color : `${b.color}55`, backgroundColor: selected ? `${b.color}33` : `${b.color}14` }, dim && { opacity: 0.45 }]}>
      <Ionicons name={b.icon as any} size={14} color={b.color} />
      <Text style={[styles.text, { color: b.color }]}>{b.label.toUpperCase()}</Text>
      {selected ? <Ionicons name="checkmark-circle" size={14} color={b.color} /> : null}
    </View>
  );
  if (!onPress) return <View testID={testID}>{body}</View>;
  return (
    <Pressable testID={testID} onPress={onPress} hitSlop={4} style={styles.press}>
      {body}
    </Pressable>
  );
}

const useStyles = makeStyles(() => ({
  pill: { flexDirection: "row", alignItems: "center", gap: spacing.xs, paddingHorizontal: spacing.md, height: 30, borderRadius: radius.pill, borderWidth: 1 },
  text: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1 },
  press: { minHeight: 44, justifyContent: "center" },
}));
