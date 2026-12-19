// Global display size for the phone app. Every style built with makeStyles, every icon
// and the spacing/radius tokens are multiplied by this factor. The website stays at 1.
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

import { storage } from "@/src/utils/storage";

const KEY = "display_scale_v2"; // v2: reset everyone to full size
export const SCALE_OPTIONS = [
  { value: 0.5, label: "50%" },
  { value: 0.75, label: "75%" },
  { value: 1, label: "100%" },
] as const;

const isWeb = Platform.OS === "web";
export const DEFAULT_SCALE = 1;

let current: number = DEFAULT_SCALE;
let raw = false;
const listeners = new Set<() => void>();

export const getScale = () => (raw ? 1 : current);
export const sz = (n: number) => n * getScale();

export function setScale(v: number) {
  if (isWeb || v === current) return;
  current = v;
  storage.setItem(KEY, v);
  listeners.forEach((l) => l());
}

if (!isWeb) {
  storage.getItem(KEY, DEFAULT_SCALE as number).then((v) => {
    if (typeof v === "number" && SCALE_OPTIONS.some((o) => o.value === v) && v !== current) {
      current = v;
      listeners.forEach((l) => l());
    }
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useScale() {
  return useSyncExternalStore(subscribe, () => current, () => current);
}

// Run a style factory with unscaled tokens (makeStyles scales the result once).
export function withRawScale<T>(fn: () => T): T {
  raw = true;
  try {
    return fn();
  } finally {
    raw = false;
  }
}

const SCALED = new Set([
  "fontSize", "lineHeight", "letterSpacing",
  "width", "height", "minWidth", "minHeight", "maxWidth", "maxHeight",
  "padding", "paddingTop", "paddingBottom", "paddingLeft", "paddingRight", "paddingHorizontal", "paddingVertical", "paddingStart", "paddingEnd",
  "margin", "marginTop", "marginBottom", "marginLeft", "marginRight", "marginHorizontal", "marginVertical", "marginStart", "marginEnd",
  "gap", "rowGap", "columnGap",
  "borderRadius", "borderTopLeftRadius", "borderTopRightRadius", "borderBottomLeftRadius", "borderBottomRightRadius",
  "top", "bottom", "left", "right",
]);

export function scaleStyles<T extends Record<string, any>>(sheet: T, k: number): T {
  if (k === 1) return sheet;
  const out: Record<string, any> = {};
  for (const name of Object.keys(sheet)) {
    const style = sheet[name];
    if (!style || typeof style !== "object") {
      out[name] = style;
      continue;
    }
    const s: Record<string, any> = {};
    for (const prop of Object.keys(style)) {
      const v = style[prop];
      s[prop] = typeof v === "number" && SCALED.has(prop) ? v * k : v;
    }
    out[name] = s;
  }
  return out as T;
}
