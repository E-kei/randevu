import React from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@/src/components/Icon";

import { makeStyles, spacing } from "@/src/theme";

// Must match AVATAR_COLORS in backend/server.py
export const AVATAR_COLORS = ["#D4FF00", "#00E676", "#FF3D00", "#FFEA00", "#FF4081", "#18FFFF"];

export function ColorPicker({ value, onChange, testID }: { value: string | null; onChange: (c: string) => void; testID: string }) {
  const styles = useStyles();
  return (
    <View style={styles.row} testID={testID}>
      {AVATAR_COLORS.map((c) => (
        <Pressable
          key={c}
          testID={`${testID}-${c.slice(1)}`}
          accessibilityLabel={`Color ${c}`}
          onPress={() => onChange(c)}
          style={[styles.swatch, { backgroundColor: c }, value === c && styles.selected]}
        >
          {value === c ? <Ionicons name="checkmark" size={18} color="#0A0B0F" /> : null}
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, marginBottom: spacing.md },
  swatch: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent" },
  selected: { borderColor: c.onSurface, transform: [{ scale: 1.1 }] },
}));
