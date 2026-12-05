import React, { useEffect, useState } from "react";
import { StyleProp, Text, TextStyle } from "react-native";

import { typewriterPalette } from "@/src/theme";
import { useSettings } from "@/src/settings";

// Reading pace 315 words/min × ~5 characters per word = 1575 letters/min → ~38ms per letter.
const WPM = 315;
const MS_PER_CHAR = 60000 / (WPM * 5);
const STEP = 1; // one letter at a time
const GLOW = 3; // newest letters glow in the chosen colour
// Remember progress per text so recycled list rows don't restart.
const progress = new Map<string, number>();

type Props = {
  text: string;
  id?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  testID?: string;
  delay?: number;
  active?: boolean; // typing starts the first time this becomes true (row revealed on screen)
};

export function TypewriterText({ text, id, style, numberOfLines, testID, delay = 0, active = true }: Props) {
  const { typewriterColor } = useSettings();
  const glowColor = typewriterPalette[typewriterColor].color;
  const total = text.length;
  const key = id ?? text;
  const [shown, setShown] = useState(() => progress.get(key) ?? 0);
  const [started, setStarted] = useState(() => active || (progress.get(key) ?? 0) > 0);

  useEffect(() => {
    if (active) setStarted(true);
  }, [active]);

  useEffect(() => {
    progress.set(key, shown);
    if (!started || shown >= total) return;
    const t = setTimeout(() => setShown((n) => Math.min(total, n + STEP)), shown === 0 ? delay + MS_PER_CHAR * STEP : MS_PER_CHAR * STEP);
    return () => clearTimeout(t);
  }, [shown, total, key, delay, started]);

  const done = shown >= total;
  const glowStart = done ? shown : Math.max(0, shown - GLOW);
  const before = text.slice(0, glowStart);
  const leading = done ? "" : text.slice(glowStart, shown);
  const rest = text.slice(shown);

  return (
    <Text style={style} numberOfLines={numberOfLines} testID={testID} onLongPress={() => setShown(total)}>
      {before}
      {leading ? <Text style={{ color: glowColor }}>{leading}</Text> : null}
      {rest ? <Text style={{ color: "transparent" }}>{rest}</Text> : null}
    </Text>
  );
}
