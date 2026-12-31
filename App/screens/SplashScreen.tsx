import { Linking, View, StyleSheet } from "react-native";
import { useEffect, useRef } from "react";
import LottieView from "lottie-react-native";
import {
  isSignInWithEmailLink,
  onAuthStateChanged,
} from "@react-native-firebase/auth";
import { useNavigation } from "@react-navigation/native";
import { auth } from "../config/firebaseConfig";
import { getLocalOnboarded, navigateAfterAuth } from "../hooks/authRouting";
import { getContext } from "../hooks/context";
import { useTheme } from "../hooks/themeContext";

const MIN_SPLASH_MS = 1600;

export default function SplashScreen() {
  const { isDark, theme } = useTheme();
  const { pendingPostId, setPendingPostId } = getContext();
  const pendingRef = useRef(pendingPostId);
  pendingRef.current = pendingPostId;

  const navigation = useNavigation<any>();
  const mountedAtRef = useRef(Date.now());

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (timer) clearTimeout(timer);
      const elapsed = Date.now() - mountedAtRef.current;
      const remaining = Math.max(0, MIN_SPLASH_MS - elapsed);

      timer = setTimeout(async () => {
        if (!active) return;
        try {
          if (user) {
            await navigateAfterAuth(
              navigation,
              user.uid,
              pendingRef.current,
              setPendingPostId,
            );
          } else {
            // If launched from a passwordless email link, let App.tsx finish signing in
            const initialUrl = await Linking.getInitialURL().catch(() => null);
            if (initialUrl) {
              const isEmailLink = await isSignInWithEmailLink(
                auth,
                initialUrl,
              ).catch(() => false);
              if (isEmailLink) return;
            }

            if (!active) return;
            navigation.reset({
              index: 0,
              routes: [{ name: "SignupScreen" }],
            });
          }
        } catch (error) {
          console.error("error on splashscreen", error);
          if (!active) return;
          if (user) {
            const onboarded = await getLocalOnboarded(user.uid);
            navigation.reset({
              index: 0,
              routes: [{ name: onboarded ? "TabGroup" : "OnBoardingScreen" }],
            });
          } else {
            navigation.reset({
              index: 0,
              routes: [{ name: "LoginScreen" }],
            });
          }
        }
      }, remaining);
    });

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      unsubscribe();
    };
  }, [navigation, setPendingPostId]);

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: isDark ? theme.background : theme.surface },
      ]}
    >
      <LottieView
        source={require("../assets/zenaone_splash.json")}
        autoPlay
        loop={false}
        style={styles.lottie}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#ffffff",
  },
  lottie: {
    width: 280,
    height: 280,
  },
});
