import { getApp, getApps } from "@react-native-firebase/app";
import {
  getAnalytics,
  logEvent,
  setUserId,
} from "@react-native-firebase/analytics";
import { app } from "../config/firebaseConfig";

const analyticsInstance = async () => {
  const resolvedApp = getApps().length > 0 ? getApp() : await app;
  return getAnalytics(resolvedApp);
};

export const setAnalyticsUserId = async (uid: string | null): Promise<void> => {
  try {
    await setUserId(await analyticsInstance(), uid);
  } catch (error) {
    console.warn("Analytics setUserId failed:", error);
  }
};

export const logAuthEvent = async (
  type: "login" | "sign_up",
  method: "email" | "google",
): Promise<void> => {
  try {
    const analytics = await analyticsInstance();
    if (type === "login") {
      await logEvent(analytics, "login", { method });
    } else {
      await logEvent(analytics, "sign_up", { method });
    }
  } catch (error) {
    console.warn("Analytics auth event failed:", error);
  }
};

export const logArticleView = async (
  postId: string,
  category?: string,
): Promise<void> => {
  try {
    await logEvent(await analyticsInstance(), "select_content", {
      content_type: category || "article",
      item_id: postId,
    });
  } catch (error) {
    console.warn("Analytics article view failed:", error);
  }
};

export const logShareEvent = async (
  postId: string,
  category?: string,
): Promise<void> => {
  try {
    await logEvent(await analyticsInstance(), "share", {
      content_type: category || "article",
      item_id: postId,
      method: "native_share",
    });
  } catch (error) {
    console.warn("Analytics share event failed:", error);
  }
};

export const logSearchEvent = async (searchTerm: string): Promise<void> => {
  try {
    await logEvent(await analyticsInstance(), "search", {
      search_term: searchTerm,
    });
  } catch (error) {
    console.warn("Analytics search event failed:", error);
  }
};

export const logScreen = async (screenName: string): Promise<void> => {
  try {
    await logEvent(await analyticsInstance(), "screen_view", {
      screen_name: screenName,
      screen_class: screenName,
    });
  } catch (error) {
    console.warn("Analytics screen view failed:", error);
  }
};
