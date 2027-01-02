import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  ViewToken,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { Bell } from "lucide-react-native";
import {
  pullFeed,
  loadBreakingNews,
  incrementViewsForPosts,
} from "../hooks/fireStoreOperations";
import { recordImpressionSkip } from "../hooks/userPersonalization";
import { loadHomeFeedCache, saveHomeFeedCache } from "../hooks/feedCache";
import { getContext } from "../hooks/context";
import { useTheme } from "../hooks/themeContext";
import { requestNotificationPermissionOnce } from "../hooks/notificationPermission";
import PostCard from "../components/PostCard";
import BreakingNewsCarousel from "../components/BreakingNewsCarousel";
import { FeedSkeletonList } from "../components/SkeletonLoader";
import {
  useFonts,
  Manrope_600SemiBold,
  Manrope_800ExtraBold,
} from "@expo-google-fonts/manrope";

export default function HomeScreen() {
  const [fontsLoaded, fontError] = useFonts({
    Manrope_600SemiBold,
    Manrope_800ExtraBold,
  });
  const [products, setProducts] = useState<any[]>([]);
  const [queue, setQueue] = useState<any[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [breakingNews, setBreakingNews] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const loadingMoreRef = useRef(false);
  const refreshingRef = useRef(false);
  const isMountedRef = useRef(true);
  const fetchRequestIdRef = useRef(0);
  const breakingNewsRef = useRef<any[]>([]);
  const impressedPostsRef = useRef<Map<string, any>>(new Map());
  const pendingViewPostsRef = useRef<Map<string, any>>(new Map());
  const tappedIdsRef = useRef<Set<string>>(new Set());
  const recordedSkipIdsRef = useRef<Set<string>>(new Set());
  const viewFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigation = useNavigation<any>();

  const flushPendingViews = useCallback(() => {
    if (viewFlushTimerRef.current) {
      clearTimeout(viewFlushTimerRef.current);
      viewFlushTimerRef.current = null;
    }
    if (pendingViewPostsRef.current.size === 0) return;
    const batch = Array.from(pendingViewPostsRef.current.values());
    pendingViewPostsRef.current.clear();
    void incrementViewsForPosts(batch);
  }, []);

  const flushSkippedImpressions = useCallback(() => {
    let skippedThisFlush = 0;
    const maxSkipsPerFlush = 12;
    for (const [id, post] of impressedPostsRef.current.entries()) {
      if (tappedIdsRef.current.has(id) || recordedSkipIdsRef.current.has(id)) {
        continue;
      }
      recordedSkipIdsRef.current.add(id);
      void recordImpressionSkip(post);
      skippedThisFlush += 1;
      if (skippedThisFlush >= maxSkipsPerFlush) break;
    }
  }, []);

  const viewabilityConfigRef = useRef({
    itemVisiblePercentThreshold: 60,
    minimumViewTime: 1000,
  });

  const onViewableItemsChangedRef = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      let addedView = false;
      for (const token of viewableItems) {
        const item = token.item;
        if (!token.isViewable || !item?.id) continue;
        if (!impressedPostsRef.current.has(item.id)) {
          impressedPostsRef.current.set(item.id, item);
          pendingViewPostsRef.current.set(item.id, item);
          addedView = true;
        }
      }
      if (addedView && !viewFlushTimerRef.current) {
        viewFlushTimerRef.current = setTimeout(() => {
          viewFlushTimerRef.current = null;
          if (pendingViewPostsRef.current.size === 0) return;
          const batch = Array.from(pendingViewPostsRef.current.values());
          pendingViewPostsRef.current.clear();
          void incrementViewsForPosts(batch);
        }, 1500);
      }
    },
  );

  useEffect(() => {
    isMountedRef.current = true;
    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background" || nextState === "inactive") {
        flushPendingViews();
        flushSkippedImpressions();
      }
    });
    return () => {
      isMountedRef.current = false;
      appStateSub.remove();
      flushPendingViews();
      flushSkippedImpressions();
    };
  }, [flushPendingViews, flushSkippedImpressions]);
  const { theme } = useTheme();

  const { pendingPostId, setPendingPostId, unreadCount } = getContext();
  useEffect(() => {
    if (!pendingPostId) return;
    navigation.navigate("PostView", { postId: pendingPostId });
    setPendingPostId(null);
  }, [pendingPostId, navigation, setPendingPostId]);

  const fetchInitial = useCallback(
    async (forceServer = false, silent = false) => {
      const requestId = ++fetchRequestIdRef.current;

      if (!silent) {
        setLoading(true);
        setFeedError(null);
        setLoadMoreError(false);
      }

      try {
        const [unseenPosts, breaking] = await Promise.all([
          pullFeed(50, { reset: true, forceServer }),
          loadBreakingNews(5, { forceServer }).catch(() => null),
        ]);

        const rankedPosts =
          unseenPosts.length > 0
            ? unseenPosts
            : await pullFeed(50, {
                reset: true,
                ignoreViewed: true,
                forceServer,
              });

        if (!isMountedRef.current || requestId !== fetchRequestIdRef.current) {
          return;
        }

        const firstFive = rankedPosts.slice(0, 5);
        const rest = rankedPosts.slice(5);
        const nextBreaking =
          breaking !== null ? breaking : breakingNewsRef.current;

        if (breaking !== null) {
          breakingNewsRef.current = breaking;
          setBreakingNews(breaking);
        }
        setProducts(firstFive);
        setQueue(rest);
        setHasMore(true);
        setFeedError(null);
        setLoadMoreError(false);

        void saveHomeFeedCache({
          products: firstFive,
          queue: rest,
          breakingNews: nextBreaking,
        });
      } catch (error: any) {
        if (!isMountedRef.current || requestId !== fetchRequestIdRef.current) {
          return;
        }
        const code = error?.code ? ` (${error.code})` : "";
        console.warn("Couldn't load the feed:", error?.message ?? error);
        if (!silent) {
          setFeedError(`Couldn't load the feed${code}.`);
        }
      } finally {
        if (
          !silent &&
          isMountedRef.current &&
          requestId === fetchRequestIdRef.current
        ) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;

    const bootstrapFeed = async () => {
      const cached = await loadHomeFeedCache();
      if (cancelled || !isMountedRef.current) return;

      const hasCachedContent =
        cached !== null &&
        (cached.products.length > 0 || cached.breakingNews.length > 0);

      if (hasCachedContent) {
        breakingNewsRef.current = cached.breakingNews;
        setProducts(cached.products);
        setQueue(cached.queue);
        setBreakingNews(cached.breakingNews);
        setFeedError(null);
        setHasMore(true);
        setLoading(false);
        void fetchInitial(false, true);
      } else {
        void fetchInitial(false, false);
      }
    };

    void bootstrapFeed();

    return () => {
      cancelled = true;
    };
  }, [fetchInitial]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void requestNotificationPermissionOnce();
    }, 1200);
    return () => clearTimeout(timer);
  }, []);

  const loadMore = async (forceServer = false) => {
    if (loadingMoreRef.current || refreshingRef.current) return;
    if (!hasMore && !forceServer) return;
    if (loadMoreError && !forceServer) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);

    try {
      let currentQueue = [...queue];

      // If there aren't enough posts waiting, fetch more
      if (currentQueue.length < 10) {
        const newPosts = await pullFeed(50, { forceServer });
        const existingIds = new Set([
          ...products.map((p) => p.id),
          ...currentQueue.map((p) => p.id),
        ]);
        const uniqueNew = newPosts.filter((p) => !existingIds.has(p.id));
        currentQueue = [...currentQueue, ...uniqueNew];
      }

      // Nothing left to show
      if (currentQueue.length === 0) {
        setHasMore(false);
        setLoadMoreError(false);
        return;
      }

      // Get the next 10 posts
      const nextPosts = currentQueue.slice(0, 10);

      // Display them
      setProducts((prev) => [...prev, ...nextPosts]);

      // Remove them from the queue
      setQueue(currentQueue.slice(nextPosts.length));
      setLoadMoreError(false);
    } catch (err: any) {
      // Offline / unreachable Firestore: stop retrying automatically, the user
      // can tap the footer to try again. This used to spam one timeout per
      // onEndReached event.
      console.warn("Couldn't load more posts:", err?.message ?? err);
      setLoadMoreError(true);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  const handleRefresh = async () => {
    if (refreshingRef.current || loadingMoreRef.current) return;

    const requestId = ++fetchRequestIdRef.current;
    refreshingRef.current = true;
    setRefreshing(true);

    try {
      flushPendingViews();
      flushSkippedImpressions();
      const currentIds = new Set(products.map((post) => post.id));

      const [unseenPosts, breaking] = await Promise.all([
        pullFeed(50, {
          reset: true,
          ignoreViewed: false,
          forceServer: true,
        }),
        loadBreakingNews(5, { forceServer: true }).catch(() => null),
      ]);

      // Fall back to all published posts if the user has already seen almost everything
      const rankedPosts =
        unseenPosts.length >= 5
          ? unseenPosts
          : await pullFeed(50, {
              reset: true,
              ignoreViewed: true,
              forceServer: true,
            });

      if (!isMountedRef.current || requestId !== fetchRequestIdRef.current) {
        return;
      }

      const fresh = rankedPosts.filter((post) => !currentIds.has(post.id));
      const alreadyShown = rankedPosts.filter((post) =>
        currentIds.has(post.id),
      );
      const ordered = [...fresh, ...alreadyShown];

      const firstFive = ordered.slice(0, 5);
      const rest = ordered.slice(5);
      const nextBreaking =
        breaking !== null ? breaking : breakingNewsRef.current;

      if (breaking !== null) {
        breakingNewsRef.current = breaking;
        setBreakingNews(breaking);
      }
      setProducts(firstFive);
      setQueue(rest);
      setHasMore(true);
      setLoadMoreError(false);
      setFeedError(null);

      void saveHomeFeedCache({
        products: firstFive,
        queue: rest,
        breakingNews: nextBreaking,
      });
    } catch (err: any) {
      if (!isMountedRef.current || requestId !== fetchRequestIdRef.current) {
        return;
      }
      console.warn("Couldn't refresh the feed:", err?.message ?? err);
      if (products.length === 0) {
        const code = err?.code ? ` (${err.code})` : "";
        setFeedError(`Couldn't load the feed${code}.`);
      } else {
        setLoadMoreError(true);
      }
    } finally {
      refreshingRef.current = false;
      if (isMountedRef.current) {
        setRefreshing(false);
      }
    }
  };

  // header date, e.g. "Sunday, December 13"
  const formatToday = () =>
    new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(new Date());

  const TopBar = () => (
    <View
      style={[
        Styles.topBar,
        { backgroundColor: theme.surface, borderBottomColor: theme.divider },
      ]}
    >
      <Text style={[Styles.brandTitle, { color: theme.text }]}>ZenaOne</Text>
      <Pressable
        onPress={() => navigation.navigate("Notifications")}
        style={({ pressed }) => [Styles.bellBtn, pressed && { opacity: 0.7 }]}
        hitSlop={10}
        accessibilityLabel="Notifications"
      >
        <Bell color={theme.icon} size={22} strokeWidth={2} />
        {unreadCount > 0 ? (
          <View
            style={[
              Styles.unreadBadge,
              { backgroundColor: theme.breaking, borderColor: theme.surface },
            ]}
          >
            <Text style={Styles.unreadBadgeText}>
              {unreadCount > 9 ? "9+" : unreadCount}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );

  const SectionHeader = ({ topPadding = 12 }: { topPadding?: number }) => (
    <View style={[Styles.sectionHeader, { paddingTop: topPadding }]}>
      <Text style={[Styles.date, { color: theme.textMuted }]}>
        {formatToday()}
      </Text>
      <Text
        style={[Styles.feedTitle, { color: theme.text }]}
        numberOfLines={1}
      >
        Today's News
      </Text>
    </View>
  );

  const renderPostItem = useCallback(
    ({ item }: { item: any }) => (
      <PostCard
        post={item}
        onPress={() => {
          tappedIdsRef.current.add(item.id);
          navigation.navigate("PostView", { postId: item.id });
        }}
      />
    ),
    [navigation],
  );

  if (loading || (!fontsLoaded && !fontError)) {
    return (
      <SafeAreaView
        style={[Styles.ParentContainer, { backgroundColor: theme.surface }]}
        edges={["top"]}
      >
        <TopBar />
        <View style={[Styles.feedBody, { backgroundColor: theme.background }]}>
          <SectionHeader topPadding={14} />
          <FeedSkeletonList count={3} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[Styles.ParentContainer, { backgroundColor: theme.surface }]}
      edges={["top"]}
    >
      <TopBar />
      <FlatList
        style={[Styles.feedBody, { backgroundColor: theme.background }]}
        ListHeaderComponent={
          <View>
            <BreakingNewsCarousel
              posts={breakingNews}
              onPressPost={(post) =>
                navigation.navigate("PostView", { postId: post.id })
              }
            />
            <SectionHeader topPadding={breakingNews.length > 0 ? 4 : 14} />
          </View>
        }
        data={products}
        renderItem={renderPostItem}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={5}
        removeClippedSubviews={true}
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator
              color={theme.accent}
              style={{ marginVertical: 16 }}
            />
          ) : loadMoreError ? (
            <Pressable
              onPress={() => loadMore(true)}
              style={[Styles.footerRetry, { backgroundColor: theme.accentSoft }]}
            >
              <Text
                style={[Styles.footerRetryText, { color: theme.accentText }]}
              >
                Couldn't load more. Tap to retry
              </Text>
            </Pressable>
          ) : !hasMore && products.length > 0 ? (
            <Text style={[Styles.endText, { color: theme.textSubtle }]}>
              You're all caught up.
            </Text>
          ) : (
            <View style={{ height: 12 }} />
          )
        }
        ListEmptyComponent={
          <View style={Styles.emptyState}>
            <Text style={[Styles.emptyTitle, { color: theme.text }]}>
              {feedError ?? "No news yet"}
            </Text>
            <Text style={[Styles.emptyText, { color: theme.textSubtle }]}>
              {feedError
                ? "Check your connection and try again."
                : "Published posts will show up here."}
            </Text>
            {feedError ? (
              <Pressable
                onPress={() => fetchInitial(true)}
                style={[Styles.retryBtn, { backgroundColor: theme.accentSoft }]}
              >
                <Text style={[Styles.retryText, { color: theme.accentText }]}>
                  Retry
                </Text>
              </Pressable>
            ) : null}
          </View>
        }
        keyExtractor={(item) => item.id}
        viewabilityConfig={viewabilityConfigRef.current}
        onViewableItemsChanged={onViewableItemsChangedRef.current}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        onEndReached={() => loadMore()}
        onEndReachedThreshold={0.2}
      />
    </SafeAreaView>
  );
}

const Styles = StyleSheet.create({
  ParentContainer: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  feedBody: {
    flex: 1,
    backgroundColor: "#f6f5f8",
  },
  sectionHeader: {
    paddingHorizontal: 14,
    paddingBottom: 12,
    gap: 2,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f0f5",
  },
  brandTitle: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 22,
    letterSpacing: -0.4,
    color: "#111827",
  },
  bellBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadBadge: {
    position: "absolute",
    top: 3,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#e11d48",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: "#ffffff",
  },
  unreadBadgeText: {
    color: "#ffffff",
    fontSize: 9,
    fontWeight: "800",
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingVertical: 48,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1a1a1a",
    textAlign: "center",
  },
  emptyText: {
    fontSize: 12,
    lineHeight: 18,
    color: "#8a8794",
    textAlign: "center",
  },
  retryBtn: {
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "#eeeaf6",
  },
  retryText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#250e5e",
  },
  footerRetry: {
    marginHorizontal: 16,
    marginVertical: 18,
    paddingVertical: 10,
    borderRadius: 20,
    alignItems: "center",
    backgroundColor: "#eeeaf6",
  },
  footerRetryText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#250e5e",
  },
  endText: {
    textAlign: "center",
    fontSize: 11,
    color: "#8a8794",
    marginVertical: 18,
  },
  date: {
    fontFamily: "Manrope_600SemiBold",
    fontSize: 11,
    letterSpacing: 1.1,
    textTransform: "uppercase",
    color: "#6b6875",
  },
  feedTitle: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
    color: "#111827",
  },
});
