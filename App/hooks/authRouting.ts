import { doc, getDoc } from "@react-native-firebase/firestore";
import { db } from "../config/firebaseConfig";
import { setAnalyticsUserId } from "./analytics";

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
  const userDoc = await getDoc(doc(db, "users", uid));
  const isOnboarded = userDoc.exists() && Boolean(userDoc.data()?.isOnboarded);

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
    case "auth/too-many-requests":
      return "Too many attempts. Please try again later.";
    case "auth/network-request-failed":
      return "Network error. Check your internet connection.";
    default:
      return error?.message || fallback;
  }
}
