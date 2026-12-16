import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  ActionCodeSettings,
  isSignInWithEmailLink,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  UserCredential,
} from "@react-native-firebase/auth";
import { auth } from "../config/firebaseConfig";

const PENDING_EMAIL_KEY = "pendingEmailForSignIn";
const FIREBASE_AUTH_DOMAIN = "newsapp-9d962.firebaseapp.com";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ACTION_CODE_SETTINGS: ActionCodeSettings = {
  url: `https://${FIREBASE_AUTH_DOMAIN}/__/auth/links`,
  handleCodeInApp: true,
  android: {
    packageName: "com.mickey.NewsApp",
    installApp: true,
  },
  iOS: {
    bundleId: "com.mickey.NewsApp",
  },
};

export const isValidEmail = (email: string): boolean =>
  EMAIL_REGEX.test(email.trim());

export const getPendingSignInEmail = async (): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem(PENDING_EMAIL_KEY);
  } catch {
    return null;
  }
};

export const clearPendingSignInEmail = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(PENDING_EMAIL_KEY);
  } catch {
    // ignore
  }
};

export const sendPasswordlessEmailLink = async (
  rawEmail: string,
): Promise<string> => {
  const email = rawEmail.trim();
  if (!isValidEmail(email)) {
    throw { code: "auth/invalid-email" };
  }

  await sendSignInLinkToEmail(auth, email, ACTION_CODE_SETTINGS);
  await AsyncStorage.setItem(PENDING_EMAIL_KEY, email);
  return email;
};

export type EmailLinkCompletionResult =
  | { status: "not_email_link" }
  | { status: "needs_email"; url: string }
  | { status: "signed_in"; credential: UserCredential; isNewUser: boolean };

export const tryCompleteEmailLinkSignIn = async (
  url: string,
  explicitEmail?: string,
): Promise<EmailLinkCompletionResult> => {
  const valid = await isSignInWithEmailLink(auth, url);
  if (!valid) {
    return { status: "not_email_link" };
  }

  const email = (explicitEmail ?? (await getPendingSignInEmail()) ?? "").trim();
  if (!email) {
    return { status: "needs_email", url };
  }

  const credential = await signInWithEmailLink(auth, email, url);
  await clearPendingSignInEmail();

  const isNewUser = Boolean(credential.additionalUserInfo?.isNewUser);
  return { status: "signed_in", credential, isNewUser };
};
