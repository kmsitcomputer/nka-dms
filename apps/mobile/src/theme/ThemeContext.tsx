import AsyncStorage from "@react-native-async-storage/async-storage";
import { Appearance, useColorScheme } from "react-native";
import * as SystemUI from "expo-system-ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { setMobileThemeMode } from "./resolveMobileStyle";

type ThemeMode = "light" | "dark";
type ThemeContextValue = { mode: ThemeMode; dark: boolean; setMode: (mode: ThemeMode) => Promise<void> };

const STORAGE_KEY = "nka_mobile_theme";
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(systemScheme === "dark" ? "dark" : "light");

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(STORAGE_KEY).then((saved) => {
      if (!active) return;
      if (saved === "light" || saved === "dark") {
        setModeState(saved);
        Appearance.setColorScheme(saved);
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setMobileThemeMode(mode === "dark");
    Appearance.setColorScheme(mode);
    void SystemUI.setBackgroundColorAsync(mode === "dark" ? "#071811" : "#ecfdf5").catch(() => undefined);
  }, [mode]);

  const setMode = useCallback(async (next: ThemeMode) => {
    setModeState(next);
    setMobileThemeMode(next === "dark");
    Appearance.setColorScheme(next);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The in-memory/system theme still applies if local preference storage fails.
    }
  }, []);

  const value = useMemo(() => ({ mode, dark: mode === "dark", setMode }), [mode, setMode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useMobileTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useMobileTheme must be used inside ThemeProvider");
  return value;
}
