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
  background: "#111827",
  surface: "#1F2937",
  surfaceAlt: "#182231",
  card: "#1F2937",
  border: "#374151",
  borderSubtle: "#2D3748",
  divider: "#283244",
  text: "#F9FAFB",
  textBody: "#E5E7EB",
  textSecondary: "#D1D5DB",
  textMuted: "#9CA3AF",
  textSubtle: "#9CA3AF",
  placeholder: "#6B7280",
  accent: "#A78BFA",
  accentSoft: "#2E264A",
  accentText: "#C4B5FD",
  primaryBtn: "#2563EB",
  primaryBtnDisabled: "#374151",
  kicker: "#FBBF24",
  breaking: "#FB7185",
  breakingText: "#FDA4AF",
  danger: "#F87171",
  skeleton: "#374151",
  thumbnailBg: "#273244",
  tabBar: "#111827",
  tabBarBorder: "#1F2937",
  tabActive: "#F9FAFB",
  tabInactive: "#6B7280",
  icon: "#F9FAFB",
  iconMuted: "#9CA3AF",
  pressed: "#273244",
  avatarBg: "#374151",
  dotIdle: "#4B5563",
  arrowBtnBg: "#374151",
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
