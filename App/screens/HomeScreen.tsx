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
  const loadingMoreRef = useRef(false);
  const refreshingRef = useRef(false);
  const navigation = useNavigation<any>();

  const { pendingPostId, setPendingPostId } = getContext();
  if (pendingPostId) {
    navigation.navigate("PostView", { postId: pendingPostId });
    setPendingPostId(null);
  }

  const fetchInitial = useCallback(async () => {
    setLoading(true);
    setFeedError(null);

    try {
      const rankedPosts = await pullFeed(50, { reset: true });

      const firstFive = rankedPosts.slice(0, 5);

      setProducts(firstFive);
      setQueue(rankedPosts.slice(5));

      // don't let storage bookkeeping hold the screen hostage
      void incrementViewsForPosts(firstFive);
    } catch (error: any) {
      console.error("Native Firestore Error: ", error);
      const code = error?.code ? ` (${error.code})` : "";
      setFeedError(`Couldn't load the feed${code}.`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitial();
  }, [fetchInitial]);

  const loadMore = async () => {
    if (loadingMoreRef.current || refreshingRef.current) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);

    try {
      let currentQueue = [...queue];

      // If there aren't enough posts waiting, fetch more
      if (currentQueue.length < 10) {
        const newPosts = await pullFeed(50);
        currentQueue = [...currentQueue, ...newPosts];
      }

      // Nothing left to show
      if (currentQueue.length === 0) {
        return;
      }

      // Get the next 10 posts
      const nextPosts = currentQueue.slice(0, 10);

      // Display them
      setProducts((prev) => [...prev, ...nextPosts]);

      // Remove them from the queue
      setQueue(currentQueue.slice(nextPosts.length));

      // Mark these posts as viewed
      await incrementViewsForPosts(nextPosts);
    } catch (err) {
      console.error("Failed to load more posts:", err);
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
      });

      const firstFive = rankedPosts.slice(0, 5);

      setProducts(firstFive);
      setQueue(rankedPosts.slice(5));

      void incrementViewsForPosts(firstFive);
    } catch (err) {
      console.error("Failed to refresh feed:", err);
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
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" />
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
          ) : null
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
              <Pressable onPress={fetchInitial} style={Styles.retryBtn}>
                <Text style={Styles.retryText}>Retry</Text>
              </Pressable>
            ) : null}
          </View>
        }
        keyExtractor={(item) => item.id}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        onEndReached={loadMore}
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
