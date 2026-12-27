import { useMemo } from "react";
import { StyleSheet } from "react-native";

export type ColorScheme = "light";

// Clean, fresh, teal-accented palette with a single emergency red.
const light = {
  surface: "#F5FAF9",
  onSurface: "#0B1F1D",
  surfaceSecondary: "#FFFFFF",
  onSurfaceSecondary: "#24423F",
  surfaceTertiary: "#E6F2F0",
  onSurfaceTertiary: "#4B6A66",
  surfaceInverse: "#0B1F1D",
  onSurfaceInverse: "#FFFFFF",
  brand: "#0F8B80",
  onBrand: "#FFFFFF",
  brandPrimary: "#0F8B80",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#0B6B63",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#D7F0EC",
  onBrandTertiary: "#0B5C55",
  success: "#15803D",
  onSuccess: "#FFFFFF",
  warning: "#B45309",
  onWarning: "#FFFFFF",
  error: "#DC2626",
  onError: "#FFFFFF",
  info: "#2563EB",
  onInfo: "#FFFFFF",
  border: "#D3E3E0",
  borderStrong: "#0F8B80",
  divider: "#E3EEEC",
  muted: "#6B8480",
};

export type ThemeColors = typeof light;
export const defaultScheme = "light" satisfies ColorScheme;
export const themes: { light: ThemeColors } = { light };
export const colors = light;

export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  return { scheme: "light", colors: light };
}

export function makeStyles(factory: (colors: ThemeColors) => Record<string, any>): () => any {
  return function useStyles(): any {
    const { colors: c } = useTheme();
    return useMemo(() => StyleSheet.create(factory(c)), [c]);
  };
}
