import React from "react";
import { Image, Platform, Text, TextProps } from "react-native";

import { emoteSrc, EmoteUrls } from "@/src/emotes";

const CODE_RE = /:([a-z0-9_]{2,32}):/gi;

// Renders :shortcode: as inline emote images; only codes the server approved (urls) are replaced.
export function EmoteText({ text, urls, size = 22, ...props }: TextProps & { text: string; urls: EmoteUrls; size?: number }) {
  if (!urls || !Object.keys(urls).length) return <Text {...props}>{text}</Text>;
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(CODE_RE)) {
    const url = urls[m[1].toLowerCase()];
    if (!url || m.index === undefined) continue;
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(
      Platform.OS === "web"
        ? React.createElement("img", {
            key: `${m.index}`, src: emoteSrc(url), alt: m[0], title: m[0], "data-testid": `emote-${m[1].toLowerCase()}`,
            style: { height: size, width: "auto", maxWidth: size * 2, verticalAlign: "middle", margin: "0 1px" },
          })
        : <Image key={`${m.index}`} source={{ uri: emoteSrc(url) }} style={{ width: size, height: size }} accessibilityLabel={m[0]} />,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <Text {...props}>{parts}</Text>;
}

export const hasEmotes = (urls: EmoteUrls) => !!urls && Object.keys(urls).length > 0;
