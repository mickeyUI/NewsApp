import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  FlatList,
  ImageBackground,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react-native";
import { useTheme } from "../hooks/themeContext";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const CARD_GAP = 12;
const SIDE_PADDING = 14;
const CARD_WIDTH = Math.min(SCREEN_WIDTH - 54, 340);
const SNAP_INTERVAL = CARD_WIDTH + CARD_GAP;

type Props = {
  posts: any[];
  onPressPost: (post: any) => void;
};

const formatRelativeTime = (dateString?: string) => {
  if (!dateString) return "";
  const posted = new Date(dateString).getTime();
  if (Number.isNaN(posted)) return "";

  const minutes = Math.max(0, Math.floor((Date.now() - posted) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  return `${Math.floor(hours / 24)}d ago`;
};

export default function BreakingNewsCarousel({ posts, onPressPost }: Props) {
  const { theme } = useTheme();
  const listRef = useRef<FlatList<any>>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.35,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 750,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  if (!posts || posts.length === 0) return null;

  const safeIndex = Math.min(activeIndex, posts.length - 1);

  const scrollToIndex = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(posts.length - 1, nextIndex));
    setActiveIndex(clamped);
    listRef.current?.scrollToOffset({
      offset: clamped * SNAP_INTERVAL,
      animated: true,
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Animated.View style={[styles.liveDot, { opacity: pulse }]} />
          <Text style={[styles.headerLabel, { color: theme.breakingText }]}>
            BREAKING COVERAGE
          </Text>
        </View>

        {posts.length > 1 ? (
          <View style={styles.navArrows}>
            <Pressable
              onPress={() => scrollToIndex(safeIndex - 1)}
              disabled={safeIndex === 0}
              style={({ pressed }) => [
                styles.arrowBtn,
                { backgroundColor: theme.arrowBtnBg },
                safeIndex === 0 && styles.arrowBtnDisabled,
                pressed && safeIndex > 0 && styles.pressed,
              ]}
              hitSlop={6}
              accessibilityLabel="Previous breaking story"
            >
              <ChevronLeft color="#ffffff" size={16} strokeWidth={2.4} />
            </Pressable>

            <Pressable
              onPress={() => scrollToIndex(safeIndex + 1)}
              disabled={safeIndex >= posts.length - 1}
              style={({ pressed }) => [
                styles.arrowBtn,
                { backgroundColor: theme.arrowBtnBg },
                safeIndex >= posts.length - 1 && styles.arrowBtnDisabled,
                pressed && safeIndex < posts.length - 1 && styles.pressed,
              ]}
              hitSlop={6}
              accessibilityLabel="Next breaking story"
            >
              <ChevronRight color="#ffffff" size={16} strokeWidth={2.4} />
            </Pressable>
          </View>
        ) : null}
      </View>

      <FlatList
        ref={listRef}
        data={posts}
        horizontal
        keyExtractor={(item) => item.id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={SNAP_INTERVAL}
        snapToAlignment="start"
        decelerationRate="fast"
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={{ width: CARD_GAP }} />}
        onMomentumScrollEnd={(event) => {
          const offsetX = event.nativeEvent.contentOffset.x;
          const index = Math.round(offsetX / SNAP_INTERVAL);
          setActiveIndex(Math.max(0, Math.min(posts.length - 1, index)));
        }}
        renderItem={({ item }) => {
          const categoryLabel = item.category || "News";
          const timeLabel = formatRelativeTime(item.postedAt ?? item.scrapedAt);

          return (
            <Pressable
              onPress={() => onPressPost(item)}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            >
              <ImageBackground
                source={item.headerImage ? { uri: item.headerImage } : undefined}
                resizeMode="cover"
                style={styles.cardImage}
              >
                <LinearGradient
                  colors={[
                    "rgba(15, 18, 28, 0.25)",
                    "rgba(15, 18, 28, 0.48)",
                    "rgba(10, 12, 20, 0.92)",
                  ]}
                  locations={[0, 0.45, 1]}
                  style={styles.gradient}
                >
                  <View style={styles.topPills}>
                    <View style={styles.breakingPill}>
                      <Animated.View
                        style={[styles.breakingPillDot, { opacity: pulse }]}
                      />
                      <Text style={styles.breakingPillText}>BREAKING</Text>
                    </View>

                    <View style={styles.categoryPill}>
                      <Text style={styles.categoryPillText} numberOfLines={1}>
                        {categoryLabel}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.bottomContent}>
                    <Text style={styles.headline} numberOfLines={2}>
                      {item.summarizedText || item.originalText}
                    </Text>

                    <View style={styles.bottomMeta}>
                      <Text style={styles.timeText}>{timeLabel}</Text>
                      <View style={styles.tapRow}>
                        <Text style={styles.tapText}>Tap to read</Text>
                        <ArrowUpRight color="#fda4af" size={14} strokeWidth={2.3} />
                      </View>
                    </View>
                  </View>
                </LinearGradient>
              </ImageBackground>
            </Pressable>
          );
        }}
      />

      {posts.length > 1 ? (
        <View style={styles.pagination}>
          {posts.map((post, index) => {
            const active = index === safeIndex;
            return (
              <View
                key={post.id}
                style={[
                  styles.dot,
                  active
                    ? styles.dotActive
                    : [styles.dotIdle, { backgroundColor: theme.dotIdle }],
                ]}
              />
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 10,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SIDE_PADDING,
    marginBottom: 10,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#e11d48",
  },
  headerLabel: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 12,
    letterSpacing: 1.1,
    color: "#be123c",
  },
  navArrows: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  arrowBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#1f2937",
    alignItems: "center",
    justifyContent: "center",
  },
  arrowBtnDisabled: {
    opacity: 0.35,
  },
  listContent: {
    paddingHorizontal: SIDE_PADDING,
  },
  card: {
    width: CARD_WIDTH,
    height: 186,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#181824",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 6,
  },
  cardImage: {
    flex: 1,
  },
  gradient: {
    flex: 1,
    justifyContent: "space-between",
    padding: 14,
  },
  topPills: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  breakingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#e11d48",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  breakingPillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#ffffff",
  },
  breakingPillText: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 10,
    letterSpacing: 0.8,
    color: "#ffffff",
  },
  categoryPill: {
    backgroundColor: "rgba(17, 24, 39, 0.72)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  categoryPillText: {
    fontFamily: "Manrope_600SemiBold",
    fontSize: 11,
    color: "#f9fafb",
  },
  bottomContent: {
    gap: 8,
  },
  headline: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 16,
    lineHeight: 22,
    color: "#ffffff",
  },
  bottomMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  timeText: {
    fontSize: 12,
    color: "#d1d5db",
  },
  tapRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  tapText: {
    fontFamily: "Manrope_600SemiBold",
    fontSize: 12,
    color: "#fda4af",
  },
  pagination: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 10,
  },
  dot: {
    height: 5,
    borderRadius: 999,
  },
  dotActive: {
    width: 18,
    backgroundColor: "#e11d48",
  },
  dotIdle: {
    width: 5,
    backgroundColor: "#cbd5e1",
  },
  pressed: {
    opacity: 0.9,
  },
});
