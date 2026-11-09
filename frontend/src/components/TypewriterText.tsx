import React, { useEffect, useMemo, useState } from "react";
import { StyleProp, Text, TextStyle } from "react-native";

import { useTheme } from "@/src/theme";

// Average adult silent reading pace ≈ 250 words per minute → 240ms per word.
const MS_PER_WORD = 60000 / 250;
// Remember progress per text so recycled list rows don't restart.
const progress = new Map<string, number>();

type Props = {
  text: string;
  id?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  testID?: string;
  delay?: number;
};

export function TypewriterText({ text, id, style, numberOfLines, testID, delay = 0 }: Props) {
  const { colors } = useTheme();
  const tokens = useMemo(() => text.split(/(\s+)/).filter((t) => t.length > 0), [text]);
  const wordIdx = useMemo(() => {
    const idx: number[] = [];
    tokens.forEach((t, i) => {
      if (!/^\s+$/.test(t)) idx.push(i);
    });
    return idx;
  }, [tokens]);
  const total = wordIdx.length;
  const key = id ?? text;
  const [shown, setShown] = useState(() => progress.get(key) ?? 0);

  useEffect(() => {
    progress.set(key, shown);
    if (shown >= total) return;
    const t = setTimeout(() => setShown((n) => n + 1), shown === 0 ? delay + MS_PER_WORD : MS_PER_WORD);
    return () => clearTimeout(t);
  }, [shown, total, key, delay]);

  const cut = shown >= total ? tokens.length : shown === 0 ? 0 : wordIdx[shown - 1] + 1;
  const lastWordStart = shown > 0 && shown < total ? wordIdx[shown - 1] : -1;
  const before = tokens.slice(0, lastWordStart >= 0 ? lastWordStart : cut).join("");
  const leading = lastWordStart >= 0 ? tokens.slice(lastWordStart, cut).join("") : "";
  const rest = tokens.slice(cut).join("");

  return (
    <Text style={style} numberOfLines={numberOfLines} testID={testID} onLongPress={() => setShown(total)}>
      {before}
      {leading ? <Text style={{ color: colors.brandPrimary }}>{leading}</Text> : null}
      {rest ? <Text style={{ color: "transparent" }}>{rest}</Text> : null}
    </Text>
  );
}
