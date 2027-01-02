import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

const THEME_STORAGE_KEY = "themeMode";

export type ThemeColors = {
  background: string;
  surface: string;
  surfaceAlt: string;
  card: string;
  border: string;
  borderSubtle: string;
  divider: string;
  text: string;
  textBody: string;
  textSecondary: string;
  textMuted: string;
  textSubtle: string;
  placeholder: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  primaryBtn: string;
  primaryBtnDisabled: string;
  kicker: string;
  breaking: string;
  breakingText: string;
  danger: string;
  skeleton: string;
  thumbnailBg: string;
  tabBar: string;
  tabBarBorder: string;
  tabActive: string;
  tabInactive: string;
  icon: string;
  iconMuted: string;
  pressed: string;
  avatarBg: string;
  dotIdle: string;
  arrowBtnBg: string;
  statusBar: "light" | "dark";
};

export const lightTheme: ThemeColors = {
  background: "#f6f5f8",
  surface: "#ffffff",
  surfaceAlt: "#f7f7f8",
  card: "#ffffff",
  border: "#e5e5ea",
  borderSubtle: "#eceaf2",
  divider: "#f0eef5",
  text: "#111827",
  textBody: "#1f2937",
  textSecondary: "#4b5563",
  textMuted: "#6b6875",
  textSubtle: "#8a8794",
  placeholder: "#9b98a5",
  accent: "#250e5e",
  accentSoft: "#eeeaf6",
  accentText: "#250e5e",
  primaryBtn: "#1d4ed8",
  primaryBtnDisabled: "#9aa6c9",
  kicker: "#b45309",
  breaking: "#e11d48",
  breakingText: "#be123c",
  danger: "#EF4444",
  skeleton: "#e3e1ea",
  thumbnailBg: "#f3f2f7",
  tabBar: "#ffffff",
  tabBarBorder: "#e5e5ea",
  tabActive: "#2c2b2e",
  tabInactive: "#808080",
  icon: "#111827",
  iconMuted: "#8a8794",
  pressed: "#f9f8fc",
  avatarBg: "#101825",
  dotIdle: "#cbd5e1",
  arrowBtnBg: "#1f2937",
  statusBar: "dark",
};

export const darkTheme: ThemeColors = {
  background: "#1b1d20",
  surface: "#23262a",
  surfaceAlt: "#262a2f",
  card: "#31363c",
  border: "#4d4d4e",
  borderSubtle: "#3d4248",
  divider: "#3e434a",
  text: "#F5F6F7",
  textBody: "#E4E6EA",
  textSecondary: "#C9CDD3",
  textMuted: "#A1A7B0",
  textSubtle: "#8D939C",
  placeholder: "#7A8089",
  accent: "#968eaf",
  accentSoft: "#38334a",
  accentText: "#C4B5FD",
  primaryBtn: "#84b1f8",
  primaryBtnDisabled: "#43484f",
  kicker: "#FBBF24",
  breaking: "#FB7185",
  breakingText: "#FDA4AF",
  danger: "#F87171",
  skeleton: "#3a3f46",
  thumbnailBg: "#272b30",
  tabBar: "#1b1d20",
  tabBarBorder: "#2e3238",
  tabActive: "#F5F6F7",
  tabInactive: "#7E848D",
  icon: "#F5F6F7",
  iconMuted: "#9BA1AA",
  pressed: "#3a4047",
  avatarBg: "#454b52",
  dotIdle: "#525860",
  arrowBtnBg: "#3b4047",
  statusBar: "light",
};

type ThemeContextType = {
  isDark: boolean;
  theme: ThemeColors;
  hydrated: boolean;
  toggleTheme: () => void;
  setDarkMode: (value: boolean) => void;
};

const ThemeContext = createContext<ThemeContextType | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [isDark, setIsDark] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (alive && stored === "dark") {
          setIsDark(true);
        }
      } catch (err) {
        console.warn("Failed to load theme preference:", err);
      } finally {
        if (alive) setHydrated(true);
      }
    })();

    return () => {
      alive = false;
    };
  }, []);

  const setDarkMode = useCallback((value: boolean) => {
    setIsDark(value);
    void AsyncStorage.setItem(
      THEME_STORAGE_KEY,
      value ? "dark" : "light",
    ).catch((err) => {
      console.warn("Failed to save theme preference:", err);
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      void AsyncStorage.setItem(
        THEME_STORAGE_KEY,
        next ? "dark" : "light",
      ).catch((err) => {
        console.warn("Failed to save theme preference:", err);
      });
      return next;
    });
  }, []);

  const theme = isDark ? darkTheme : lightTheme;

  const value = useMemo(
    () => ({
      isDark,
      theme,
      hydrated,
      toggleTheme,
      setDarkMode,
    }),
    [hydrated, isDark, setDarkMode, theme, toggleTheme],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return context;
}
