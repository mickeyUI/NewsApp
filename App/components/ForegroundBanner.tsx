import React, { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bell, X } from "lucide-react-native";
import { AppNotification } from "../hooks/notificationsStorage";
import { useTheme } from "../hooks/themeContext";

type Props = {
  notification: AppNotification | null;
  onPress: (notification: AppNotification) => void;
  onDismiss: () => void;
};

export default function ForegroundBanner({
  notification,
  onPress,
  onDismiss,
}: Props) {
  const insets = useSafeAreaInsets();
  const { isDark, theme } = useTheme();
  const translateY = useRef(new Animated.Value(-140)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!notification) return;

    translateY.setValue(-140);
    opacity.setValue(0);

    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        speed: 18,
        bounciness: 5,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(() => {
      onDismiss();
    }, 5000);

    return () => clearTimeout(timer);
  }, [notification, onDismiss, opacity, translateY]);

  if (!notification) return null;

  return (
    <Animated.View
      style={[
        styles.wrapper,
        {
          top: insets.top + 8,
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      <Pressable
        onPress={() => onPress(notification)}
        style={({ pressed }) => [
          styles.banner,
          isDark && {
            backgroundColor: theme.surface,
            borderColor: "rgba(251, 113, 133, 0.4)",
          },
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.iconBox}>
          <Bell color="#ffffff" size={16} strokeWidth={2.3} />
        </View>

        <View style={styles.textWrap}>
          <Text
            style={[styles.title, { color: isDark ? theme.text : "#ffffff" }]}
            numberOfLines={1}
          >
            {notification.title}
          </Text>
          {notification.body ? (
            <Text
              style={[
                styles.body,
                { color: isDark ? theme.textSecondary : "#cbd5e1" },
              ]}
              numberOfLines={2}
            >
              {notification.body}
            </Text>
          ) : null}
        </View>

        <Pressable
          onPress={(event) => {
            event.stopPropagation();
            onDismiss();
          }}
          hitSlop={10}
          style={styles.closeBtn}
          accessibilityLabel="Dismiss notification"
        >
          <X color={isDark ? theme.iconMuted : "#94a3b8"} size={16} />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 12,
    right: 12,
    zIndex: 999,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#141422",
    borderRadius: 14,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(225, 29, 72, 0.35)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 12,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#e11d48",
    alignItems: "center",
    justifyContent: "center",
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
  },
  body: {
    color: "#cbd5e1",
    fontSize: 12,
    lineHeight: 16,
  },
  closeBtn: {
    padding: 4,
  },
  pressed: {
    opacity: 0.92,
  },
});
