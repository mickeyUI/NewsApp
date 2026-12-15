import { useEffect, useRef } from "react";
import {
  Animated,
  Easing,
  View,
  Text,
  Pressable,
  Image,
  StyleSheet,
} from "react-native";
import { Eye, BookOpen, Rss } from "lucide-react-native";

type Props = {
  post: any;
  onPress: () => void;
  highlightQuery?: string;
  timeStyle?: "absolute" | "relative";
};

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const formatDate = (dateString?: string) => {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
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

function Highlighted({ text, query }: { text?: string; query?: string }) {
  const value = typeof text === "string" ? text : "";
  const trimmed = query?.trim();

  if (!trimmed) return <>{value}</>;

  const tokens = Array.from(new Set(trimmed.split(/\s+/).filter(Boolean))).map(
    escapeRegExp,
  );

  if (tokens.length === 0) return <>{value}</>;

  const parts = value.split(new RegExp(`(${tokens.join("|")})`, "gi"));

  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <Text key={index} style={styles.highlight}>
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </>
  );
}

export default function PostCard({
  post,
  onPress,
  highlightQuery,
  timeStyle = "absolute",
}: Props) {
  const dateSource = post.postedAt ?? post.scrapedAt;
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
          opacity,
          transform: [{ translateY }, { scale }],
        },
      ]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={({ pressed }) => (pressed ? styles.pressed : undefined)}
      >
        {post.headerImage ? (
          <Image
            source={{ uri: post.headerImage }}
            resizeMode="cover"
            style={styles.image}
          />
        ) : null}

        <View style={styles.textContainer}>
          <Text style={styles.title} numberOfLines={2}>
            <Highlighted text={post.summarizedText} query={highlightQuery} />
          </Text>
          {post.originalText ? (
            <Text numberOfLines={2} style={styles.excerpt}>
              {post.originalText}
            </Text>
          ) : null}
        </View>

        <View style={styles.metrics}>
          <View style={styles.metric}>
            <Eye color="gray" size={13} strokeWidth={2} />
            <Text style={styles.metricText}>{post.views ?? 0}</Text>
          </View>
          <View style={styles.metric}>
            <BookOpen color="gray" size={13} strokeWidth={2} />
            <Text style={styles.metricText}>{post.read ?? 0}</Text>
          </View>
          {post.channelSource && post.channelSource !== "unknown" ? (
            <View style={styles.metric}>
              <Rss color="gray" size={13} strokeWidth={2} />
              <Text style={styles.metricText}>{post.channelSource}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.footer}>
          <Text style={styles.metaData}>{post.channelUsername}</Text>
          <Text style={styles.metaData}>
            {timeStyle === "relative"
              ? timeAgo(dateSource)
              : formatDate(dateSource)}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#ffffff",
    marginHorizontal: 12,
    marginBottom: 14,
    borderRadius: 10,
    overflow: "hidden",
    shadowColor: "black",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
    elevation: 8,
  },
  pressed: {
    opacity: 0.9,
  },
  image: {
    width: "100%",
    height: 150,
  },
  textContainer: {
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 6,
    gap: 3,
  },
  title: {
    fontSize: 13,
    fontWeight: "bold",
  },
  excerpt: {
    fontSize: 11,
    color: "#2d2d2d",
  },
  highlight: {
    backgroundColor: "#ffd66b",
    color: "#1a1a1a",
  },
  metrics: {
    flexDirection: "row",
    width: "100%",
    justifyContent: "flex-start",
    gap: 10,
    paddingHorizontal: 10,
  },
  metric: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  metricText: {
    color: "gray",
    fontSize: 10,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 8,
  },
  metaData: {
    color: "gray",
    fontSize: 10,
  },
});
