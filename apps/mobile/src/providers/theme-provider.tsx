import { darkColors, lightColors, radii, spacing, typography } from "@/theme";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useColorScheme } from "react-native";

const STORAGE_KEY = "propninja.theme";

export type ThemeMode = "light" | "dark" | "system";

type ThemeContextValue = {
  colors: typeof lightColors;
  radii: typeof radii;
  spacing: typeof spacing;
  typography: typeof typography;
  mode: ThemeMode;
  isDark: boolean;
  setMode: (mode: ThemeMode) => void;
};

const fallback: ThemeContextValue = {
  colors: lightColors,
  radii,
  spacing,
  typography,
  mode: "system",
  isDark: false,
  setMode: () => undefined,
};

const ThemeContext = createContext<ThemeContextValue>(fallback);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>("system");

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (stored === "light" || stored === "dark" || stored === "system") {
        setModeState(stored);
      }
    });
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void AsyncStorage.setItem(STORAGE_KEY, next);
  }, []);

  const isDark = mode === "dark" || (mode === "system" && system === "dark");
  const value = useMemo<ThemeContextValue>(
    () => ({
      colors: isDark ? darkColors : lightColors,
      radii,
      spacing,
      typography,
      mode,
      isDark,
      setMode,
    }),
    [isDark, mode, setMode],
  );

  return <ThemeContext.Provider value={value}>{children as ReactNode}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

export { darkColors, lightColors as colors, radii, spacing, typography };
