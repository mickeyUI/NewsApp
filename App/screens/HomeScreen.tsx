import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  Pressable,
  StyleSheet,
  ImageBackground,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { pullFeed, incrementViewsForPosts } from "../hooks/fireStoreOperations";
import { getContext } from "../hooks/context";
import PostCard from "../components/PostCard";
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
  const navigation = useNavigation<any>();

  const { pendingPostId, setPendingPostId } = getContext();
  useEffect(() => {
    if (!pendingPostId) return;
    navigation.navigate("PostView", { postId: pendingPostId });
    setPendingPostId(null);
  }, [pendingPostId, navigation, setPendingPostId]);

  const fetchInitial = useCallback(async (forceServer = false) => {
    setLoading(true);
    setFeedError(null);
    setLoadMoreError(false);

    try {
      const rankedPosts = await pullFeed(50, { reset: true, forceServer });

      const firstFive = rankedPosts.slice(0, 5);

      setProducts(firstFive);
      setQueue(rankedPosts.slice(5));
      setHasMore(true);

      // don't let storage bookkeeping hold the screen hostage
      void incrementViewsForPosts(firstFive);
    } catch (error: any) {
      const code = error?.code ? ` (${error.code})` : "";
      console.warn("Couldn't load the feed:", error?.message ?? error);
      setFeedError(`Couldn't load the feed${code}.`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitial();
  }, [fetchInitial]);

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
        currentQueue = [...currentQueue, ...newPosts];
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

      // Mark these posts as viewed (bookkeeping must not block the feed)
      void incrementViewsForPosts(nextPosts);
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

    refreshingRef.current = true;
    setRefreshing(true);

    try {
      // Start over from the newest post and include posts the user already
      // saw, otherwise a refresh would skip the whole visible feed.
      const rankedPosts = await pullFeed(50, {
        reset: true,
        ignoreViewed: true,
        forceServer: true,
      });

      const firstFive = rankedPosts.slice(0, 5);

      setProducts(firstFive);
      setQueue(rankedPosts.slice(5));
      setHasMore(true);
      setLoadMoreError(false);
      setFeedError(null);

      void incrementViewsForPosts(firstFive);
    } catch (err: any) {
      console.warn("Couldn't refresh the feed:", err?.message ?? err);
      if (products.length === 0) {
        const code = err?.code ? ` (${err.code})` : "";
        setFeedError(`Couldn't load the feed${code}.`);
      } else {
        setLoadMoreError(true);
      }
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  };

  // header date, e.g. "Sunday, December 13"
  const formatToday = () =>
    new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(new Date());

  const BreakingNewsCards = ({ content }: { content: any }) => {
    if (!content) {
      return;
    }
    return (
      <View
        style={{
          height: 150,
          backgroundColor: "gray",
          borderRadius: 30,
          marginVertical: 20,
          opacity: 0.8,
          overflow: "hidden",
        }}
      >
        <ImageBackground
          source={{ uri: content.headerImage }}
          style={{ flex: 1, padding: 10 }}
        >
          <Text>{content.summarizedText}</Text>
        </ImageBackground>
      </View>
    );
  };

  if (loading || (!fontsLoaded && !fontError)) {
    return (
      <View style={Styles.ParentContainer}>
        <View style={{ paddingHorizontal: 10, paddingTop: 20, paddingBottom: 12 }}>
          <Text style={Styles.date}>{formatToday()}</Text>
          <Text style={Styles.feedTitle} numberOfLines={1}>
            Todays News
          </Text>
        </View>
        <FeedSkeletonList count={3} />
      </View>
    );
  }

  return (
    <View style={Styles.ParentContainer}>
      {/* <ScrollView horizontal={true} style={{ padding: 10, backgroundColor: "", flexDirection: "row", }}>
        <View style={{height: 40,width: 100,marginHorizontal: 5, backgroundColor: "white", borderRadius: 20,  justifyContent: "center", shadowColor: "black", shadowOffset: {width: 0, height: 4,}, shadowOpacity: 0.3, shadowRadius: 6, elevation: 14,}}>
          <Text style={{color: "black", textAlign: "center",}}>Sports</Text>
        </View>
      </ScrollView> */}
      <FlatList
        style={{ backgroundColor: "#ededed", flex: 1 }}
        ListHeaderComponent={
          <View
            style={{ paddingHorizontal: 10, paddingTop: 20, paddingBottom: 20 }}
          >
            <BreakingNewsCards content={breakingNews[0]} />
            <Text style={Styles.date}>{formatToday()}</Text>
            <Text style={Styles.feedTitle} numberOfLines={1}>
              Todays News
            </Text>
          </View>
        }
        data={products}
        renderItem={({ item }) => (
          <PostCard
            post={item}
            onPress={() =>
              navigation.navigate("PostView", { postId: item.id })
            }
          />
        )}
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator style={{ marginVertical: 16 }} />
          ) : loadMoreError ? (
            <Pressable
              onPress={() => loadMore(true)}
              style={Styles.footerRetry}
            >
              <Text style={Styles.footerRetryText}>
                Couldn't load more. Tap to retry
              </Text>
            </Pressable>
          ) : !hasMore && products.length > 0 ? (
            <Text style={Styles.endText}>You're all caught up.</Text>
          ) : (
            <View style={{ height: 12 }} />
          )
        }
        ListEmptyComponent={
          <View style={Styles.emptyState}>
            <Text style={Styles.emptyTitle}>{feedError ?? "No news yet"}</Text>
            <Text style={Styles.emptyText}>
              {feedError
                ? "Check your connection and try again."
                : "Published posts will show up here."}
            </Text>
            {feedError ? (
              <Pressable
                onPress={() => fetchInitial(true)}
                style={Styles.retryBtn}
              >
                <Text style={Styles.retryText}>Retry</Text>
              </Pressable>
            ) : null}
          </View>
        }
        keyExtractor={(item) => item.id}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        onEndReached={() => loadMore()}
        onEndReachedThreshold={0.2}
      />
    </View>
  );
}

const Styles = StyleSheet.create({
  ParentContainer: {
    flex: 1,
    backgroundColor: "#1a191911",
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
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: "#8a8794",
    marginBottom: 2,
  },
  feedTitle: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -1,
    color: "#250e5e",
  },
});
