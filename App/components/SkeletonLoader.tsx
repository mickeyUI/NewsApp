import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from "react-native";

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
  return <Animated.View style={[styles.box, style, { opacity: pulse }]} />;
}

export function PostCardSkeleton() {
  const pulse = usePulseOpacity();

  return (
    <View style={styles.card}>
      <SkeletonBox pulse={pulse} style={styles.cardImage} />
      <View style={styles.cardBody}>
        <SkeletonBox pulse={pulse} style={[styles.line, { width: "92%" }]} />
        <SkeletonBox pulse={pulse} style={[styles.line, { width: "74%" }]} />
        <SkeletonBox
          pulse={pulse}
          style={[styles.lineSm, { width: "100%", marginTop: 4 }]}
        />
        <SkeletonBox pulse={pulse} style={[styles.lineSm, { width: "65%" }]} />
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

  return (
    <View style={styles.articleWrap}>
      <View style={styles.articleHeader}>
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
    marginHorizontal: 12,
    marginBottom: 14,
    borderRadius: 10,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  cardImage: {
    width: "100%",
    height: 150,
    borderRadius: 0,
  },
  cardBody: {
    padding: 10,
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
    paddingHorizontal: 10,
    paddingBottom: 12,
    paddingTop: 4,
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
