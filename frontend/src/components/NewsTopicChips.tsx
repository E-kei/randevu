import React from "react";
import { Chip, ChipRow } from "@/src/components/ui";

export const NEWS_TOPICS = [
  { key: "tech", label: "Tech", icon: "hardware-chip" },
  { key: "entertainment", label: "Entertainment", icon: "film" },
  { key: "science", label: "Science", icon: "flask" },
  { key: "gaming", label: "Gaming", icon: "game-controller" },
  { key: "art", label: "Art", icon: "color-palette" },
  { key: "money", label: "Money", icon: "cash" },
];

export function NewsTopicChips({ value, onChange, testID }: { value: string[]; onChange: (v: string[]) => void; testID: string }) {
  const toggle = (k: string) => onChange(value.includes(k) ? value.filter((t) => t !== k) : [...value, k]);
  return (
    <ChipRow testID={testID}>
      {NEWS_TOPICS.map((t) => (
        <Chip key={t.key} testID={`${testID}-${t.key}`} icon={t.icon} label={t.label} selected={value.includes(t.key)} onPress={() => toggle(t.key)} />
      ))}
    </ChipRow>
  );
}
