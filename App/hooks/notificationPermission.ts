import AsyncStorage from "@react-native-async-storage/async-storage";
import { PermissionsAndroid, Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { subscribeToTopic } from "@react-native-firebase/messaging";
import { messaging } from "../config/firebaseConfig";

const PROMPTED_KEY = "notificationPermissionPrompted";

/**
 * Requests OS notification permission once for signed-in users on the home
 * feed, and subscribes to BreakingNews alerts when granted.
 */
export async function requestNotificationPermissionOnce(): Promise<void> {
  try {
    const alreadyPrompted = await AsyncStorage.getItem(PROMPTED_KEY);
    if (alreadyPrompted === "true") return;

    await AsyncStorage.setItem(PROMPTED_KEY, "true");

    let granted = false;

    if (Platform.OS === "android") {
      if (Number(Platform.Version) >= 33) {
        const hasPermission = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
        if (hasPermission) {
          granted = true;
        } else {
          const result = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
            {
              title: "Stay updated with ZenaOne",
              message:
                "Allow notifications to get breaking Ethiopian news alerts as they happen.",
              buttonPositive: "Allow",
              buttonNegative: "Not now",
            },
          );
          granted = result === PermissionsAndroid.RESULTS.GRANTED;
        }
      } else {
        granted = true;
      }
    } else {
      const existing = await Notifications.getPermissionsAsync();
      if (existing.granted) {
        granted = true;
      } else {
        const requested = await Notifications.requestPermissionsAsync();
        granted = requested.granted;
      }
    }

    if (granted) {
      await subscribeToTopic(messaging, "BreakingNews").catch(() => undefined);
    }
  } catch (error) {
    console.warn("Notification permission prompt failed:", error);
  }
}
