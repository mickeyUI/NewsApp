import { StatusBar } from "expo-status-bar";
import { Alert, AppState, Linking, StyleSheet, Text, View } from "react-native";
import {
  createStaticNavigation,
  createNavigationContainerRef,
  DarkTheme,
  DefaultTheme,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { SafeAreaProvider } from "react-native-safe-area-context";
import HomeScreen from "./screens/HomeScreen";
import Search from "./screens/Search";
import ProfileScreen from "./screens/ProfileScreen";
import PostView from "./screens/PostView";
import SplashScreen from "./screens/SplashScreen";
import LoginScreen from "./screens/LoginScreen";
import OnBoardingScreen from "./screens/OnBoardingScreen";
import SignupScreen from "./screens/SignupScreen";
import SavedScreen from "./screens/SavedScreen";
import NotificationsScreen from "./screens/NotificationsScreen";
import ForegroundBanner from "./components/ForegroundBanner";
import ErrorBoundary from "./components/ErrorBoundary";
import { RootStackParamList } from "./navigation/types";
import { Home, SearchIcon, UserRound } from "lucide-react-native";
import {
  onMessage,
  subscribeToTopic,
  onNotificationOpenedApp,
  getInitialNotification,
} from "@react-native-firebase/messaging";
import { useEffect, useMemo, useRef } from "react";
import { messaging } from "./config/firebaseConfig";
import { getContext, NotificationProvider } from "./hooks/context";
import { ThemeProvider, useTheme } from "./hooks/themeContext";
import { logAuthEvent, logScreen } from "./hooks/analytics";
import {
  flushInterestProfileSync,
  hydrateInterestProfileFromRemote,
} from "./hooks/userPersonalization";
import { tryCompleteEmailLinkSignIn } from "./hooks/emailLinkAuth";
import { getAuthErrorMessage, navigateAfterAuth } from "./hooks/authRouting";
import {
  addNotification,
  markNotificationRead,
} from "./hooks/notificationsStorage";

const TabGroup = createBottomTabNavigator({
  screenOptions: {
    tabBarActiveSize: 20,
    tabBarInactiveSize: 10,
    tabBarShowLabel: true,
    tabBarHideOnKeyboard: true,
  },
  screens: {
    Home: {
      screen: HomeScreen,
      options: {
        headerShown: false,
        tabBarIcon: ({ color, size, focused }) => (
          <Home color={color} size={20} strokeWidth={3} />
        ),
      },
    },
    Search: {
      screen: Search,
      options: {
        headerShown: false,
        tabBarIcon: ({ color, size, focused }) => (
          <SearchIcon color={color} size={20} strokeWidth={3} />
        ),
      },
    },
    Profile: {
      screen: ProfileScreen,
      options: {
        headerShown: false,
        tabBarIcon: ({ color, size, focused }) => (
          <UserRound color={color} size={20} strokeWidth={3} />
        ),
      },
    },
  },
});

const Stack = createNativeStackNavigator<RootStackParamList>({
  screenOptions: {
    animation: "slide_from_right",
    animationDuration: 240,
  },
  screens: {
    SplashScreen: {
      screen: SplashScreen,
      options: {
        headerShown: false,
        animation: "fade",
      },
    },
    LoginScreen: {
      screen: LoginScreen,
      options: {
        headerShown: false,
      },
    },
    SignupScreen: {
      screen: SignupScreen,
      options: {
        headerShown: false,
      },
    },
    OnBoardingScreen: {
      screen: OnBoardingScreen,
      options: {
        headerShown: false,
      },
    },
    TabGroup: {
      screen: TabGroup,
      options: {
        headerShown: false,
        animation: "fade",
      },
    },
    SavedPosts: {
      screen: SavedScreen,
      options: {
        headerShown: false,
        animation: "slide_from_right",
      },
    },
    Notifications: {
      screen: NotificationsScreen,
      options: {
        headerShown: false,
        animation: "slide_from_right",
      },
    },
    PostView: {
      screen: PostView,
      options: {
        headerShown: false,
        animation: "fade_from_bottom",
        animationDuration: 260,
      },
    },
  },
});

const Navigation = createStaticNavigation(Stack);
const navigationRef = createNavigationContainerRef<RootStackParamList>();

function extractNotificationContent(remoteMessage: any) {
  const title =
    remoteMessage?.notification?.title ||
    (typeof remoteMessage?.data?.title === "string"
      ? remoteMessage.data.title
      : "Breaking News");
  const body =
    remoteMessage?.notification?.body ||
    (typeof remoteMessage?.data?.body === "string"
      ? remoteMessage.data.body
      : "");
  const postId =
    typeof remoteMessage?.data?.postId === "string"
      ? remoteMessage.data.postId
      : undefined;

  return {
    id: remoteMessage?.messageId,
    title,
    body,
    postId,
  };
}

function AppContent() {
  const {
    pendingPostId,
    setPendingPostId,
    setPendingEmailLinkUrl,
    refreshUnreadCount,
    foregroundBanner,
    setForegroundBanner,
  } = getContext();
  const { isDark, theme } = useTheme();

  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: isDark,
      colors: {
        ...base.colors,
        primary: theme.tabActive,
        background: theme.background,
        card: theme.tabBar,
        text: theme.text,
        border: theme.tabBarBorder,
        notification: theme.breaking,
      },
    };
  }, [isDark, theme]);

  const routeNameRef = useRef<string | undefined>(undefined);
  const pendingPostRef = useRef(pendingPostId);
  pendingPostRef.current = pendingPostId;
  const handledLinkRef = useRef<string | null>(null);

  useEffect(() => {
    const handleIncomingUrl = async (url: string | null) => {
      if (!url || handledLinkRef.current === url) return;
      handledLinkRef.current = url;
      try {
        const result = await tryCompleteEmailLinkSignIn(url);
        if (result.status === "not_email_link") return;

        if (result.status === "needs_email") {
          setPendingEmailLinkUrl(result.url);
          if (navigationRef.isReady()) {
            navigationRef.navigate("LoginScreen");
          }
          return;
        }

        void logAuthEvent(
          result.isNewUser ? "sign_up" : "login",
          "email",
        );

        if (navigationRef.isReady()) {
          await navigateAfterAuth(
            navigationRef,
            result.credential.user.uid,
            pendingPostRef.current,
            setPendingPostId,
          );
        }
      } catch (error: any) {
        handledLinkRef.current = null;
        Alert.alert(
          "Sign-In Link Error",
          getAuthErrorMessage(
            error,
            "This sign-in link is invalid or expired. Please request a new one.",
          ),
        );
      }
    };

    void Linking.getInitialURL().then(handleIncomingUrl);
    const linkingSub = Linking.addEventListener("url", ({ url }) => {
      void handleIncomingUrl(url);
    });

    const unsubscribeForeground = onMessage(messaging, async (remoteMessage) => {
      const payload = extractNotificationContent(remoteMessage);
      const saved = await addNotification(payload);
      await refreshUnreadCount();
      setForegroundBanner(saved);
    });

    const unsubscribeOpened = onNotificationOpenedApp(
      messaging,
      async (remoteMessage) => {
        const payload = extractNotificationContent(remoteMessage);
        await addNotification({ ...payload, read: true });
        await refreshUnreadCount();
        if (payload.postId) {
          setPendingPostId(payload.postId);
        }
      },
    );

    async function checkInitialNotification() {
      try {
        await subscribeToTopic(messaging, "BreakingNews");
        const remoteMessage = await getInitialNotification(messaging);

        if (remoteMessage) {
          const payload = extractNotificationContent(remoteMessage);
          await addNotification({ ...payload, read: true });
          await refreshUnreadCount();
          if (payload.postId) {
            setPendingPostId(payload.postId);
          }
        }
      } catch (error) {
        console.warn("Notification listener error:", error);
      }
    }

    checkInitialNotification();

    void hydrateInterestProfileFromRemote();
    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background" || nextState === "inactive") {
        void flushInterestProfileSync();
      } else if (nextState === "active") {
        void hydrateInterestProfileFromRemote();
      }
    });

    return () => {
      linkingSub.remove();
      appStateSub.remove();
      unsubscribeForeground();
      unsubscribeOpened();
    };
  }, [
    refreshUnreadCount,
    setForegroundBanner,
    setPendingEmailLinkUrl,
    setPendingPostId,
  ]);

  const handleBannerPress = async (item: NonNullable<typeof foregroundBanner>) => {
    setForegroundBanner(null);
    await markNotificationRead(item.id);
    await refreshUnreadCount();

    if (navigationRef.isReady()) {
      if (item.postId) {
        navigationRef.navigate("PostView", { postId: item.postId });
      } else {
        navigationRef.navigate("Notifications");
      }
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={theme.statusBar} />
      <Navigation
        ref={navigationRef}
        theme={navTheme}
        onReady={() => {
          const current = navigationRef.getCurrentRoute()?.name;
          routeNameRef.current = current;
          if (current) void logScreen(current);
        }}
        onStateChange={() => {
          const current = navigationRef.getCurrentRoute()?.name;
          if (current && current !== routeNameRef.current) {
            routeNameRef.current = current;
            void logScreen(current);
          }
        }}
      />
      <ForegroundBanner
        notification={foregroundBanner}
        onPress={handleBannerPress}
        onDismiss={() => setForegroundBanner(null)}
      />
    </View>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <ThemeProvider>
          <NotificationProvider>
            <AppContent />
          </NotificationProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
});
