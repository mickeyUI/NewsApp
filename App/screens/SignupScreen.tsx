import React, { useEffect, useState } from "react";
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
import { useNavigation } from "@react-navigation/native";
import { Mail, MailCheck } from "lucide-react-native";
import {
  useFonts,
  Manrope_600SemiBold,
  Manrope_800ExtraBold,
} from "@expo-google-fonts/manrope";
import {
  GoogleSignInCancelledError,
  signInWithGoogle,
} from "../config/firebaseConfig";
import { getAuthErrorMessage, navigateAfterAuth } from "../hooks/authRouting";
import { logAuthEvent } from "../hooks/analytics";
import {
  sendPasswordlessEmailLink,
  tryCompleteEmailLinkSignIn,
} from "../hooks/emailLinkAuth";
import { getContext } from "../hooks/context";
import { useTheme } from "../hooks/themeContext";
import { FadeInView } from "../components/SkeletonLoader";
import GoogleIcon from "../components/GoogleIcon";

export default function SignupScreen() {
  const navigation = useNavigation<any>();
  const { isDark, theme } = useTheme();
  const onAccentText = isDark ? theme.background : "#ffffff";
  const {
    pendingPostId,
    setPendingPostId,
    pendingEmailLinkUrl,
    setPendingEmailLinkUrl,
  } = getContext();
  useFonts({ Manrope_600SemiBold, Manrope_800ExtraBold });

  const [email, setEmail] = useState("");
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [linkSentTo, setLinkSentTo] = useState<string | null>(null);
  const [loadingMode, setLoadingMode] = useState<"email" | "google" | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (pendingEmailLinkUrl) {
      setShowEmailForm(true);
      setLinkSentTo(null);
    }
  }, [pendingEmailLinkUrl]);

  const isBusy = loadingMode !== null;

  const handleSendLink = async (overrideEmail?: string) => {
    const targetEmail = (overrideEmail ?? email).trim();
    setErrorMessage(null);

    if (!targetEmail) {
      setErrorMessage("Please enter your email address.");
      return;
    }

    setLoadingMode("email");
    try {
      if (pendingEmailLinkUrl) {
        const result = await tryCompleteEmailLinkSignIn(
          pendingEmailLinkUrl,
          targetEmail,
        );
        if (result.status === "signed_in") {
          setPendingEmailLinkUrl(null);
          void logAuthEvent(result.isNewUser ? "sign_up" : "login", "email");
          await navigateAfterAuth(
            navigation,
            result.credential.user.uid,
            pendingPostId,
            setPendingPostId,
          );
          return;
        }
      }

      const sentTo = await sendPasswordlessEmailLink(targetEmail);
      setLinkSentTo(sentTo);
    } catch (error: any) {
      setErrorMessage(
        getAuthErrorMessage(error, "Could not send sign-in link. Try again."),
      );
    } finally {
      setLoadingMode(null);
    }
  };

  const handleGoogleSignup = async () => {
    setErrorMessage(null);
    setLoadingMode("google");
    try {
      const credential = await signInWithGoogle();
      void logAuthEvent("sign_up", "google");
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
        getAuthErrorMessage(error, "Google sign-up failed. Please try again."),
      );
    } finally {
      setLoadingMode(null);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
      edges={["top", "bottom"]}
    >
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
              <Text style={[styles.brand, { color: theme.accentText }]}>
                ZenaOne
              </Text>
              <Text style={[styles.title, { color: theme.text }]}>
                Create account
              </Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                Sign up to get personalized Ethiopian news and save stories.
              </Text>
            </View>

            {errorMessage ? (
              <View
                style={[
                  styles.errorBox,
                  isDark && {
                    backgroundColor: "rgba(239, 68, 68, 0.14)",
                    borderColor: "rgba(248, 113, 113, 0.4)",
                  },
                ]}
              >
                <Text
                  style={[
                    styles.errorText,
                    { color: isDark ? "#FCA5A5" : "#b91c1c" },
                  ]}
                >
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            <View style={styles.form}>
              <View style={styles.authRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.choiceButton,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                    showEmailForm && {
                      backgroundColor: theme.accent,
                      borderColor: theme.accent,
                    },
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
                    color={showEmailForm ? onAccentText : theme.accentText}
                    size={17}
                  />
                  <Text
                    style={[
                      styles.choiceButtonText,
                      { color: theme.text },
                      showEmailForm && { color: onAccentText },
                    ]}
                    maxFontSizeMultiplier={1.15}
                  >
                    Email
                  </Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.choiceButton,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                    isBusy && styles.buttonDisabled,
                    pressed && !isBusy && styles.pressed,
                  ]}
                  onPress={handleGoogleSignup}
                  disabled={isBusy}
                >
                  {loadingMode === "google" ? (
                    <ActivityIndicator color={theme.accentText} />
                  ) : (
                    <>
                      <GoogleIcon size={18} />
                      <Text
                        style={[styles.choiceButtonText, { color: theme.text }]}
                        maxFontSizeMultiplier={1.15}
                      >
                        Google
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>

              {showEmailForm ? (
                <FadeInView
                  duration={220}
                  offsetY={8}
                  style={styles.emailFields}
                >
                  {linkSentTo ? (
                    <View
                      style={[
                        styles.sentCard,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.sentIconWrap,
                          { backgroundColor: theme.accentSoft },
                        ]}
                      >
                        <MailCheck color={theme.accentText} size={22} />
                      </View>
                      <Text style={[styles.sentTitle, { color: theme.text }]}>
                        Check your inbox
                      </Text>
                      <Text
                        style={[styles.sentBody, { color: theme.textMuted }]}
                      >
                        We sent a verification link to{" "}
                        <Text style={[styles.sentEmail, { color: theme.text }]}>
                          {linkSentTo}
                        </Text>
                        . Tap it on this phone to sign in automatically.
                      </Text>
                      <View style={styles.sentActions}>
                        <Pressable
                          onPress={() => handleSendLink(linkSentTo)}
                          disabled={isBusy}
                          style={[
                            styles.resendBtn,
                            { backgroundColor: theme.accentSoft },
                          ]}
                        >
                          {loadingMode === "email" ? (
                            <ActivityIndicator
                              size="small"
                              color={theme.accentText}
                            />
                          ) : (
                            <Text
                              style={[
                                styles.resendText,
                                { color: theme.accentText },
                              ]}
                            >
                              Resend link
                            </Text>
                          )}
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            setLinkSentTo(null);
                            setErrorMessage(null);
                          }}
                          disabled={isBusy}
                        >
                          <Text
                            style={[
                              styles.changeEmailText,
                              { color: theme.textMuted },
                            ]}
                          >
                            Use different email
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <>
                      <View
                        style={[
                          styles.inputWrap,
                          {
                            backgroundColor: theme.surface,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <Mail color={theme.iconMuted} size={18} />
                        <TextInput
                          style={[styles.input, { color: theme.text }]}
                          placeholder="Email address"
                          placeholderTextColor={theme.placeholder}
                          value={email}
                          onChangeText={(text) => {
                            setEmail(text);
                            if (errorMessage) setErrorMessage(null);
                          }}
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardType="email-address"
                          textContentType="emailAddress"
                          returnKeyType="send"
                          onSubmitEditing={() => handleSendLink()}
                          editable={!isBusy}
                        />
                      </View>

                      <Pressable
                        style={({ pressed }) => [
                          styles.primaryButton,
                          { backgroundColor: theme.accent },
                          isBusy && styles.buttonDisabled,
                          pressed && !isBusy && styles.pressed,
                        ]}
                        onPress={() => handleSendLink()}
                        disabled={isBusy}
                      >
                        {loadingMode === "email" ? (
                          <ActivityIndicator color={onAccentText} />
                        ) : (
                          <Text
                            style={[
                              styles.primaryButtonText,
                              { color: onAccentText },
                            ]}
                          >
                            {pendingEmailLinkUrl
                              ? "Verify & Sign Up"
                              : "Send Sign-Up Link"}
                          </Text>
                        )}
                      </Pressable>
                    </>
                  )}
                </FadeInView>
              ) : null}
            </View>

            <View style={styles.footer}>
              <Text
                style={[styles.footerText, { color: theme.textMuted }]}
                maxFontSizeMultiplier={1.15}
              >
                Already have an account?{" "}
              </Text>
              <Pressable
                onPress={() => navigation.navigate("LoginScreen")}
                disabled={isBusy}
                hitSlop={8}
              >
                <Text
                  style={[styles.linkText, { color: theme.accentText }]}
                  maxFontSizeMultiplier={1.15}
                >
                  Log In
                </Text>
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
    fontSize: 15,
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
    paddingHorizontal: 10,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 7,
  },
  choiceButtonActive: {
    backgroundColor: "#250e5e",
    borderColor: "#250e5e",
  },
  choiceButtonText: {
    fontFamily: "Manrope_600SemiBold",
    color: "#111827",
    fontSize: 14,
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
    marginTop: 2,
  },
  primaryButtonText: {
    fontFamily: "Manrope_600SemiBold",
    color: "#ffffff",
    fontSize: 15,
  },
  sentCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e5e5ea",
    borderRadius: 14,
    padding: 16,
    alignItems: "center",
    gap: 8,
  },
  sentIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#f3f0fa",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  sentTitle: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 17,
    color: "#111827",
  },
  sentBody: {
    fontSize: 13,
    lineHeight: 19,
    color: "#6b6875",
    textAlign: "center",
  },
  sentEmail: {
    fontFamily: "Manrope_600SemiBold",
    color: "#111827",
  },
  sentActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginTop: 6,
  },
  resendBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#f3f0fa",
  },
  resendText: {
    fontFamily: "Manrope_600SemiBold",
    fontSize: 13,
    color: "#250e5e",
  },
  changeEmailText: {
    fontFamily: "Manrope_600SemiBold",
    fontSize: 13,
    color: "#6b6875",
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  pressed: {
    opacity: 0.85,
  },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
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
