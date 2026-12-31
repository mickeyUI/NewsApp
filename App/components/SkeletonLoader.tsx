import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { useTheme } from "../hooks/themeContext";

type FadeInViewProps = {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  offsetY?: number;
  style?: StyleProp<ViewStyle>;
};

/** Fades and slides content in smoothly on mount using the native driver. */
export function FadeInView({
  children,
  delay = 0,
  duration = 260,
  offsetY = 10,
  style,
}: FadeInViewProps) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(offsetY)).current;

  useEffect(() => {
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [delay, duration, opacity, translateY]);

  return (
    <Animated.View
      style={[
        style,
        {
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

function usePulseOpacity() {
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.95,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return pulse;
}

function SkeletonBox({
  style,
  pulse,
}: {
  style?: StyleProp<ViewStyle>;
  pulse: Animated.Value;
}) {
  const { theme } = useTheme();
  return (
    <Animated.View
      style={[
        styles.box,
        { backgroundColor: theme.skeleton },
        style,
        { opacity: pulse },
      ]}
    />
  );
}

export function PostCardSkeleton() {
  const pulse = usePulseOpacity();
  const { theme } = useTheme();

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.card, borderColor: theme.borderSubtle },
      ]}
    >
      <View style={styles.cardRow}>
        <View style={styles.cardBody}>
          <SkeletonBox pulse={pulse} style={[styles.pill, { width: 84 }]} />
          <SkeletonBox pulse={pulse} style={[styles.line, { width: "96%" }]} />
          <SkeletonBox pulse={pulse} style={[styles.line, { width: "78%" }]} />
        </View>
        <SkeletonBox pulse={pulse} style={styles.cardThumb} />
      </View>
      <View style={styles.cardFooter}>
        <SkeletonBox pulse={pulse} style={styles.pill} />
        <SkeletonBox pulse={pulse} style={styles.pill} />
      </View>
    </View>
  );
}

export function FeedSkeletonList({
  count = 3,
  style,
}: {
  count?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.listWrap, style]}>
      {Array.from({ length: count }).map((_, index) => (
        <PostCardSkeleton key={index} />
      ))}
    </View>
  );
}

export function PostViewSkeleton() {
  const pulse = usePulseOpacity();
  const { theme } = useTheme();

  return (
    <View style={[styles.articleWrap, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.articleHeader,
          { borderBottomColor: theme.divider },
        ]}
      >
        <SkeletonBox pulse={pulse} style={styles.headerBtn} />
        <View style={styles.headerCenter}>
          <SkeletonBox pulse={pulse} style={[styles.lineSm, { width: 110 }]} />
          <SkeletonBox pulse={pulse} style={[styles.lineXs, { width: 64 }]} />
        </View>
        <SkeletonBox pulse={pulse} style={styles.headerBtn} />
      </View>

      <View style={styles.articleContent}>
        <SkeletonBox pulse={pulse} style={styles.kicker} />
        <SkeletonBox pulse={pulse} style={[styles.titleLine, { width: "96%" }]} />
        <SkeletonBox pulse={pulse} style={[styles.titleLine, { width: "82%" }]} />
        <SkeletonBox
          pulse={pulse}
          style={[styles.lineSm, { width: "55%", marginTop: 6 }]}
        />
        <SkeletonBox pulse={pulse} style={styles.heroImage} />
        <SkeletonBox pulse={pulse} style={[styles.line, { width: "100%" }]} />
        <SkeletonBox pulse={pulse} style={[styles.line, { width: "95%" }]} />
        <SkeletonBox pulse={pulse} style={[styles.line, { width: "88%" }]} />
        <SkeletonBox pulse={pulse} style={[styles.line, { width: "70%" }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: "#e3e1ea",
    borderRadius: 6,
  },
  listWrap: {
    paddingTop: 6,
  },
  card: {
    backgroundColor: "#ffffff",
    marginHorizontal: 14,
    marginBottom: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#eceaf2",
    gap: 10,
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  cardThumb: {
    width: 90,
    height: 90,
    borderRadius: 10,
  },
  cardBody: {
    flex: 1,
    gap: 8,
  },
  line: {
    height: 14,
  },
  lineSm: {
    height: 11,
  },
  lineXs: {
    height: 9,
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 2,
  },
  pill: {
    height: 10,
    width: 72,
  },
  articleWrap: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  articleHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f0f5",
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
  },
  headerCenter: {
    alignItems: "center",
    gap: 6,
  },
  articleContent: {
    padding: 20,
    gap: 12,
  },
  kicker: {
    width: 84,
    height: 22,
    borderRadius: 999,
  },
  titleLine: {
    height: 24,
  },
  heroImage: {
    width: "100%",
    height: 210,
    borderRadius: 14,
    marginVertical: 8,
  },
});
