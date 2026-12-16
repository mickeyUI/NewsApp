import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, getDoc, getDocFromCache } from "@react-native-firebase/firestore";
import { db } from "../config/firebaseConfig";
import { setAnalyticsUserId } from "./analytics";

const onboardedKey = (uid: string) => `onboarded:${uid}`;
const FIRESTORE_TIMEOUT_MS = 5000;

export const markOnboardedLocally = async (uid: string): Promise<void> => {
  try {
    await AsyncStorage.setItem(onboardedKey(uid), "true");
  } catch {
    // ignore storage errors
  }
};

export const getLocalOnboarded = async (uid: string): Promise<boolean> => {
  try {
    return (await AsyncStorage.getItem(onboardedKey(uid))) === "true";
  } catch {
    return false;
  }
};

const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("firestore/timeout")), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function resolveIsOnboarded(uid: string): Promise<boolean> {
  const userRef = doc(db, "users", uid);

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const snap = await withTimeout(getDoc(userRef), FIRESTORE_TIMEOUT_MS);
      const onboarded = snap.exists() && Boolean(snap.data()?.isOnboarded);
      if (onboarded) {
        void markOnboardedLocally(uid);
      }
      return onboarded;
    } catch (error) {
      if (attempt === 0) {
        await sleep(600);
        continue;
      }
      console.warn("Firestore user lookup failed, using fallback:", error);
    }
  }

  try {
    const cachedSnap = await getDocFromCache(userRef);
    if (cachedSnap.exists()) {
      const onboarded = Boolean(cachedSnap.data()?.isOnboarded);
      if (onboarded) {
        void markOnboardedLocally(uid);
      }
      return onboarded;
    }
  } catch {
    // no cached user doc
  }

  return getLocalOnboarded(uid);
}

/**
 * Routes an authenticated user to their destination:
 * - OnBoardingScreen if they haven't completed onboarding yet
 * - TabGroup (and optional pending PostView) if onboarded
 */
export async function navigateAfterAuth(
  navigation: any,
  uid: string,
  pendingPostId?: string | null,
  setPendingPostId?: (id: string | null) => void,
) {
  void setAnalyticsUserId(uid);
  const isOnboarded = await resolveIsOnboarded(uid);

  if (!isOnboarded) {
    navigation.reset({
      index: 0,
      routes: [{ name: "OnBoardingScreen" }],
    });
    return;
  }

  if (pendingPostId) {
    navigation.reset({
      index: 0,
      routes: [
        { name: "TabGroup" },
        { name: "PostView", params: { postId: pendingPostId } },
      ],
    });
    setPendingPostId?.(null);
    return;
  }

  navigation.reset({
    index: 0,
    routes: [{ name: "TabGroup" }],
  });
}

export function getAuthErrorMessage(error: any, fallback: string): string {
  switch (error?.code) {
    case "auth/email-already-in-use":
      return "An account with this email already exists.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/weak-password":
      return "Password must be at least 6 characters.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password.";
    case "auth/invalid-action-code":
    case "auth/expired-action-code":
      return "This sign-in link has expired or already been used. Please request a new one.";
    case "auth/operation-not-allowed":
      return "Email link sign-in is not enabled in Firebase Authentication.";
    case "auth/too-many-requests":
      return "Too many attempts. Please try again later.";
    case "auth/network-request-failed":
      return "Network error. Check your internet connection.";
    case "firestore/unavailable":
      return "Couldn't reach the server right now. Please try again in a moment.";
    default:
      return error?.message || fallback;
  }
}
