import React, { memo, useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { BookOpen, Eye } from "lucide-react-native";
import {
  getCachedPreferredLanguage,
  getPreferredLanguage,
} from "../hooks/userPersonalization";
import { useTheme } from "../hooks/themeContext";

type Props = {
  post: any;
  onPress: () => void;
  timeStyle?: "absolute" | "relative";
};

const formatDate = (dateString?: string) => {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
};

const timeAgo = (dateString?: string) => {
  if (!dateString) return "";
  const posted = new Date(dateString).getTime();
  if (Number.isNaN(posted)) return "";

  const minutes = Math.floor((Date.now() - posted) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;

  return formatDate(dateString);
};

function PostCard({
  post,
  onPress,
  timeStyle = "relative",
}: Props) {
  const { theme } = useTheme();
  const [preferredLang, setPreferredLang] = useState<"am" | "en" | null>(
    getCachedPreferredLanguage,
  );

  useEffect(() => {
    if (preferredLang !== null) return;
    let alive = true;
    void getPreferredLanguage().then((lang) => {
      if (alive && lang) setPreferredLang(lang);
    });
    return () => {
      alive = false;
    };
  }, [preferredLang]);

  const dateSource = post.postedAt ?? post.scrapedAt;
  const sourceLabel =
    post.channelSource && post.channelSource !== "unknown"
      ? post.channelSource
      : post.channelUsername || "News";
  const headlineText = post.summarizedText || post.originalText || "";
  const fallbackEnglish = (post.originalLanguage ?? "")
    .toLowerCase()
    .startsWith("en");
  const useEnglish =
    preferredLang === "en"
      ? Boolean(post.textEn || post.originalText)
      : preferredLang === "am"
        ? !post.textAm && !post.originalText && Boolean(post.textEn)
        : fallbackEnglish;
  const rawBody =
    (useEnglish
      ? post.textEn || post.originalText || post.textAm
      : post.textAm || post.originalText || post.textEn) || "";
  const bodyPreview =
    rawBody.trim() && rawBody.trim() !== headlineText.trim()
      ? rawBody.trim()
      : "";

  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(8)).current;

  useEffect(() => {
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [opacity, translateY]);

  const handlePressIn = () => {
    Animated.spring(scale, {
      toValue: 0.98,
      speed: 35,
      bounciness: 4,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      speed: 28,
      bounciness: 6,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Animated.View
      style={[
        styles.card,
        {
          backgroundColor: theme.card,
          borderColor: theme.borderSubtle,
          opacity,
          transform: [{ translateY }, { scale }],
        },
      ]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={({ pressed }) => [styles.pressable, pressed && styles.pressed]}
      >
        <View style={styles.mainRow}>
          <View style={styles.leftColumn}>
            <Text
              style={[styles.sourceText, { color: theme.textMuted }]}
              numberOfLines={1}
            >
              {sourceLabel}
            </Text>

            <Text style={[styles.title, { color: theme.text }]}>
              {headlineText}
            </Text>

            {bodyPreview ? (
              <Text
                style={[styles.bodyPreview, { color: theme.textSecondary }]}
                numberOfLines={3}
              >
                {bodyPreview}
              </Text>
            ) : null}
          </View>

          {post.headerImage ? (
            <Image
              source={{ uri: post.headerImage }}
              resizeMode="cover"
              style={[styles.thumbnail, { backgroundColor: theme.thumbnailBg }]}
            />
          ) : null}
        </View>

        <View style={styles.footer}>
          <Text style={[styles.metaData, { color: theme.textSubtle }]}>
            {timeStyle === "relative"
              ? timeAgo(dateSource)
              : formatDate(dateSource)}
          </Text>

          <View style={styles.metrics}>
            <View style={styles.metric}>
              <Eye color={theme.iconMuted} size={13} strokeWidth={2} />
              <Text style={[styles.metricText, { color: theme.textSubtle }]}>
                {post.views ?? 0}
              </Text>
            </View>
            <View style={styles.metric}>
              <BookOpen color={theme.iconMuted} size={13} strokeWidth={2} />
              <Text style={[styles.metricText, { color: theme.textSubtle }]}>
                {post.read ?? 0}
              </Text>
            </View>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export default memo(PostCard);

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#ffffff",
    marginHorizontal: 14,
    marginBottom: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#eceaf2",
    shadowColor: "#111827",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  pressable: {
    padding: 14,
    gap: 10,
  },
  pressed: {
    opacity: 0.88,
  },
  mainRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  leftColumn: {
    flex: 1,
    gap: 6,
  },
  sourceText: {
    fontSize: 12,
    color: "#6b6875",
  },
  title: {
    fontFamily: "Manrope_700Bold",
    fontSize: 15,
    lineHeight: 21,
    color: "#111827",
  },
  bodyPreview: {
    fontSize: 13,
    lineHeight: 19,
    color: "#4b5563",
  },
  thumbnail: {
    width: 90,
    height: 90,
    borderRadius: 10,
    backgroundColor: "#f3f2f7",
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 2,
  },
  metaData: {
    color: "#8a8794",
    fontSize: 12,
  },
  metrics: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  metric: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metricText: {
    color: "#8a8794",
    fontSize: 12,
  },
});
