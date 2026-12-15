import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { signInWithEmailAndPassword } from "@react-native-firebase/auth";
import { useNavigation } from "@react-navigation/native";
import { Eye, EyeOff, Lock, Mail } from "lucide-react-native";
import {
  useFonts,
  Manrope_600SemiBold,
  Manrope_800ExtraBold,
} from "@expo-google-fonts/manrope";
import {
  auth,
  GoogleSignInCancelledError,
  signInWithGoogle,
} from "../config/firebaseConfig";
import { getAuthErrorMessage, navigateAfterAuth } from "../hooks/authRouting";
import { logAuthEvent } from "../hooks/analytics";
import { getContext } from "../hooks/context";
import { FadeInView } from "../components/SkeletonLoader";
import GoogleIcon from "../components/GoogleIcon";

export default function LoginScreen() {
  const navigation = useNavigation<any>();
  const { pendingPostId, setPendingPostId } = getContext();
  useFonts({ Manrope_600SemiBold, Manrope_800ExtraBold });

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [loadingMode, setLoadingMode] = useState<"email" | "google" | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isBusy = loadingMode !== null;

  const handleEmailLogin = async () => {
    const trimmedEmail = email.trim();
    setErrorMessage(null);

    if (!trimmedEmail || !password) {
      setErrorMessage("Please enter both your email and password.");
      return;
    }

    setLoadingMode("email");
    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        trimmedEmail,
        password,
      );
      void logAuthEvent("login", "email");
      await navigateAfterAuth(
        navigation,
        credential.user.uid,
        pendingPostId,
        setPendingPostId,
      );
    } catch (error: any) {
      setErrorMessage(
        getAuthErrorMessage(error, "Could not log in. Please try again."),
      );
    } finally {
      setLoadingMode(null);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage(null);
    setLoadingMode("google");
    try {
      const credential = await signInWithGoogle();
      void logAuthEvent("login", "google");
      await navigateAfterAuth(
        navigation,
        credential.user.uid,
        pendingPostId,
        setPendingPostId,
      );
    } catch (error: any) {
      if (
        error instanceof GoogleSignInCancelledError ||
        error?.code === "SIGN_IN_CANCELLED" ||
        error?.code === "12501"
      ) {
        return;
      }
      setErrorMessage(
        getAuthErrorMessage(error, "Google sign-in failed. Please try again."),
      );
    } finally {
      setLoadingMode(null);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <FadeInView duration={280} offsetY={12}>
            <View style={styles.header}>
              <Text style={styles.brand}>ZENAONE</Text>
              <Text style={styles.title}>Welcome back</Text>
              <Text style={styles.subtitle}>
                Sign in to continue reading your personalized feed.
              </Text>
            </View>

            {errorMessage ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            <View style={styles.form}>
              <View style={styles.authRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.choiceButton,
                    showEmailForm && styles.choiceButtonActive,
                    isBusy && styles.buttonDisabled,
                    pressed && !isBusy && styles.pressed,
                  ]}
                  onPress={() => {
                    setShowEmailForm((prev) => !prev);
                    setErrorMessage(null);
                  }}
                  disabled={isBusy}
                >
                  <Mail
                    color={showEmailForm ? "#ffffff" : "#250e5e"}
                    size={18}
                  />
                  <Text
                    style={[
                      styles.choiceButtonText,
                      showEmailForm && styles.choiceButtonTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    Email
                  </Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.choiceButton,
                    isBusy && styles.buttonDisabled,
                    pressed && !isBusy && styles.pressed,
                  ]}
                  onPress={handleGoogleLogin}
                  disabled={isBusy}
                >
                  {loadingMode === "google" ? (
                    <ActivityIndicator color="#250e5e" />
                  ) : (
                    <>
                      <GoogleIcon size={20} />
                      <Text style={styles.choiceButtonText} numberOfLines={1}>
                        Google
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>

              {showEmailForm ? (
                <FadeInView duration={220} offsetY={8} style={styles.emailFields}>
                  <View style={styles.inputWrap}>
                    <Mail color="#8a8794" size={18} />
                    <TextInput
                      style={styles.input}
                      placeholder="Email address"
                      placeholderTextColor="#9b98a5"
                      value={email}
                      onChangeText={(text) => {
                        setEmail(text);
                        if (errorMessage) setErrorMessage(null);
                      }}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="email-address"
                      textContentType="emailAddress"
                      editable={!isBusy}
                    />
                  </View>

                  <View style={styles.inputWrap}>
                    <Lock color="#8a8794" size={18} />
                    <TextInput
                      style={styles.input}
                      placeholder="Password"
                      placeholderTextColor="#9b98a5"
                      value={password}
                      onChangeText={(text) => {
                        setPassword(text);
                        if (errorMessage) setErrorMessage(null);
                      }}
                      secureTextEntry={!showPassword}
                      textContentType="password"
                      editable={!isBusy}
                    />
                    <Pressable
                      onPress={() => setShowPassword((prev) => !prev)}
                      hitSlop={8}
                      accessibilityLabel={
                        showPassword ? "Hide password" : "Show password"
                      }
                    >
                      {showPassword ? (
                        <EyeOff color="#8a8794" size={18} />
                      ) : (
                        <Eye color="#8a8794" size={18} />
                      )}
                    </Pressable>
                  </View>

                  <Pressable
                    style={({ pressed }) => [
                      styles.primaryButton,
                      isBusy && styles.buttonDisabled,
                      pressed && !isBusy && styles.pressed,
                    ]}
                    onPress={handleEmailLogin}
                    disabled={isBusy}
                  >
                    {loadingMode === "email" ? (
                      <ActivityIndicator color="#ffffff" />
                    ) : (
                      <Text style={styles.primaryButtonText}>Log In</Text>
                    )}
                  </Pressable>
                </FadeInView>
              ) : null}
            </View>

            <View style={styles.footer}>
              <Text style={styles.footerText}>Don't have an account? </Text>
              <Pressable
                onPress={() => navigation.navigate("SignupScreen")}
                disabled={isBusy}
                hitSlop={8}
              >
                <Text style={styles.linkText}>Sign Up</Text>
              </Pressable>
            </View>
          </FadeInView>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f5f8",
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  header: {
    marginBottom: 24,
  },
  brand: {
    fontFamily: "Manrope_600SemiBold",
    fontSize: 12,
    letterSpacing: 1.8,
    color: "#250e5e",
    marginBottom: 8,
  },
  title: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.6,
    color: "#111827",
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: "#6b6875",
  },
  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 16,
  },
  errorText: {
    color: "#b91c1c",
    fontSize: 13,
    lineHeight: 18,
  },
  form: {
    gap: 14,
  },
  authRow: {
    flexDirection: "row",
    gap: 12,
  },
  choiceButton: {
    flex: 1,
    height: 52,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e5e5ea",
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  choiceButtonActive: {
    backgroundColor: "#250e5e",
    borderColor: "#250e5e",
  },
  choiceButtonText: {
    fontFamily: "Manrope_600SemiBold",
    color: "#111827",
    fontSize: 15,
  },
  choiceButtonTextActive: {
    color: "#ffffff",
  },
  emailFields: {
    gap: 12,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    height: 52,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e5e5ea",
    borderRadius: 12,
    paddingHorizontal: 14,
    gap: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: "#111827",
    paddingVertical: 0,
  },
  primaryButton: {
    height: 52,
    backgroundColor: "#250e5e",
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 6,
  },
  primaryButtonText: {
    fontFamily: "Manrope_600SemiBold",
    color: "#ffffff",
    fontSize: 15,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  pressed: {
    opacity: 0.85,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 28,
  },
  footerText: {
    color: "#6b6875",
    fontSize: 14,
  },
  linkText: {
    fontFamily: "Manrope_600SemiBold",
    color: "#250e5e",
    fontSize: 14,
  },
});
