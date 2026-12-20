// Design tokens for this app. Dark-only theme from /app/design_guidelines.json.
// A plain key is a background; its `on` partner is the text/icon color on top of it.
// Build sheets with makeStyles so colors follow the active scheme.

import { useMemo } from "react";
import { Appearance, StyleSheet, useColorScheme } from "react-native";

import { getScale, scaleStyles, useScale, withRawScale } from "@/src/scale";

export type ColorScheme = "light" | "dark";

const dark = {
  surface: "#0A0B0F",
  onSurface: "#F3F4F6",
  surfaceSecondary: "#15171E",
  onSurfaceSecondary: "#E5E7EB",
  surfaceTertiary: "#20232D",
  onSurfaceTertiary: "#D1D5DB",
  surfaceInverse: "#F3F4F6",
  onSurfaceInverse: "#0A0B0F",
  muted: "#9CA3AF",

  brand: "#D4FF00",
  onBrand: "#000000",
  brandPrimary: "#D4FF00",
  onBrandPrimary: "#000000",
  brandSecondary: "#1A2000",
  onBrandSecondary: "#D4FF00",
  brandTertiary: "#263000",
  onBrandTertiary: "#D4FF00",

  success: "#00E676",
  onSuccess: "#000000",
  warning: "#FFEA00",
  onWarning: "#000000",
  error: "#FF3D00",
  onError: "#000000",
  info: "#9CA3AF",
  onInfo: "#000000",

  border: "#242733",
  borderStrong: "#3B4054",
  divider: "#1A1C25",

  scrim: "rgba(10,11,15,0.92)",
  scrimClear: "rgba(10,11,15,0)",
  overlay: "rgba(0,0,0,0.55)",
};

export type ThemeColors = typeof dark;

export const defaultScheme = "dark" satisfies ColorScheme;

// The app is dark-only: both schemes resolve to the dark palette.
export const themes: { light: ThemeColors; dark?: ThemeColors } = { light: dark, dark };

export function setColorScheme(scheme: ColorScheme | null) {
  Appearance.setColorScheme?.(scheme ?? "unspecified");
}

setColorScheme?.("dark");

export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  const system = useColorScheme();
  const scheme: ColorScheme = (system === "light" || system === "dark") && themes[system] ? system : defaultScheme;
  return { scheme, colors: themes[scheme] ?? dark };
}

export function makeStyles<T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>>(
  factory: (colors: ThemeColors) => T & StyleSheet.NamedStyles<any>,
): () => T {
  return function useStyles(): T {
    const { colors } = useTheme();
    const scale = useScale();
    // Factory runs with unscaled tokens; the whole sheet is then scaled once to the display size.
    return useMemo(() => StyleSheet.create(scaleStyles(withRawScale(() => factory(colors)), scale)), [colors, scale]);
  };
}

export const fonts = {
  display: "Rajdhani-Bold",
  displaySemi: "Rajdhani-SemiBold",
  body: "IBMPlexSans-Regular",
  bodyMedium: "IBMPlexSans-Medium",
  bodySemi: "IBMPlexSans-SemiBold",
};

// Tokens follow the display size setting (see src/scale.ts) when read inline.
const scaled = <T extends Record<string, number>>(base: T): T => {
  const o = {} as T;
  for (const k of Object.keys(base) as (keyof T)[]) Object.defineProperty(o, k, { enumerable: true, get: () => base[k] * getScale() });
  return o;
};

export const spacing = scaled({ xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 });

// Typewriter glow colours users can pick in Settings ("standard" = brand neon).
// Fixed literals: they must look identical in any scheme.
export const typewriterPalette = {
  standard: { label: "Standard", color: "#D4FF00" },
  blue: { label: "Blue", color: "#38BDF8" },
  red: { label: "Red", color: "#FF3B3B" },
  white: { label: "White", color: "#FFFFFF" },
  orange: { label: "Orange", color: "#FF9100" },
  pink: { label: "Pink", color: "#FF4FA3" },
  purple: { label: "Purple", color: "#B26BFF" },
} as const;
export type TypewriterColor = keyof typeof typewriterPalette;
export const radius = scaled({ sm: 4, md: 8, lg: 12, pill: 999 });

export const images = {
  esportsHero:
    "https://images.unsplash.com/photo-1633545495735-25df17fb9f31?crop=entropy&cs=srgb&fm=jpg&ixlib=rb-4.1.0&q=85&w=1200",
  esportsCard:
    "https://images.unsplash.com/photo-1504450758481-7338eba7524a?crop=entropy&cs=srgb&fm=jpg&ixlib=rb-4.1.0&q=85&w=1200",
  neonSetup:
    "https://images.unsplash.com/photo-1715279240000-9a50953e327d?crop=entropy&cs=srgb&fm=jpg&ixlib=rb-4.1.0&q=85&w=1200",
  retroCover:
    "https://images.unsplash.com/photo-1698064534597-e039edaa0717?crop=entropy&cs=srgb&fm=jpg&ixlib=rb-4.1.0&q=85&w=1200",
};
