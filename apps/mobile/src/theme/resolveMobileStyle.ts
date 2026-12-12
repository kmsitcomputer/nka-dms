import { Appearance, StyleSheet, type StyleProp, type ViewStyle, type TextStyle, type ImageStyle } from "react-native";

type NativeStyle = ViewStyle | TextStyle | ImageStyle;

let appDarkMode: boolean | null = null;

export function setMobileThemeMode(dark: boolean): void {
  appDarkMode = dark;
}

function luminance(hex: string): number | null {
  const value = hex.replace("#", "");
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) return null;
  const full = value.length === 3 ? [...value].map((part) => part + part).join("") : value;
  const channels = [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16) / 255).map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function mapColor(value: unknown, property: string): unknown {
  if (typeof value !== "string") return value;
  if (property === "backgroundColor" && value.toLowerCase() === "white") return "#13271e";
  if ((property === "color" || property === "tintColor") && value.toLowerCase() === "black") return "#dcebe2";
  if (!value.startsWith("#")) return value;
  const hex = value.slice(1);
  const hasAlpha = hex.length === 8;
  const opaqueHex = hasAlpha ? `#${hex.slice(0, 6)}` : value;
  const alpha = hasAlpha ? hex.slice(6) : "";
  const light = luminance(opaqueHex);
  if (light === null) return value;
  const rgb = opaqueHex.length === 4 ? [...opaqueHex.slice(1)].map((part) => parseInt(part + part, 16)) : opaqueHex.length === 7 ? [1, 3, 5].map((index) => parseInt(opaqueHex.slice(index, index + 2), 16)) : null;
  if (!rgb) return value;
  const [red, green, blue] = rgb;
  const withAlpha = (color: string) => hasAlpha ? `${color}${alpha}` : color;
  if (property === "backgroundColor") {
    if (light < 0.7) return value;
    if (red > green * 1.12 && red > blue * 1.35) return withAlpha("#3b2d11");
    return withAlpha(green > red * 1.04 ? "#10271f" : "#13271e");
  }
  if (["borderColor", "borderTopColor", "borderBottomColor", "borderLeftColor", "borderRightColor"].includes(property)) return light > 0.52 ? withAlpha("#285a42") : value;
  if (property === "color" || property === "tintColor") {
    if (red > 110 && red > blue * 1.6 && green > blue * 1.6 && red > green * 1.15) return withAlpha("#fcd34d");
    if (red > green * 1.25 && red > blue * 1.2) return withAlpha("#fca5a5");
    if (green > red * 1.2 && green > blue * 1.15) return withAlpha("#86efac");
    return light < 0.62 ? withAlpha("#dcebe2") : value;
  }
  return value;
}

/** Applies the app's persisted dark palette to existing screen styles without changing brand/action colors. */
export function resolveMobileStyle<T>(style: T): T {
  if (!(appDarkMode ?? Appearance.getColorScheme() === "dark")) return style;
  const flattened = StyleSheet.flatten(style as StyleProp<NativeStyle>);
  if (!flattened) return style;
  const mapped: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(flattened)) mapped[key] = mapColor(value, key);
  return mapped as T;
}
