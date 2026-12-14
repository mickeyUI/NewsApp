import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Clock, Inbox, RotateCw, Search, Trash2, X } from "lucide-react-native";
import { useFonts, Manrope_800ExtraBold } from "@expo-google-fonts/manrope";
import {
  loadLatestPosts,
  loadSearchCorpus,
  searchPosts,
} from "../hooks/fireStoreOperations";
import PostCard from "../components/PostCard";

const RECENT_KEY = "recentSearches";
const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 300;
const IDLE_LATEST_COUNT = 12;
const MAX_RECENT = 8;
const RESULTS_PAGE_SIZE = 15;

const CATEGORIES = [
  "All",
  "Politics",
  "Business",
  "Sports",
  "Health",
  "Entertainment",
  "International",
  "Technology",
  "Religion",
  "Neutral",
];

export default function SearchScreen() {
  const navigation = useNavigation<any>();
  useFonts({ Manrope_800ExtraBold });

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [latestPosts, setLatestPosts] = useState<any[]>([]);
  const [category, setCategory] = useState("All");
  const [recent, setRecent] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [latestLoading, setLatestLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(RESULTS_PAGE_SIZE);

  const requestRef = useRef(0);
  const trimmedQuery = query.trim();
  const isTyping = trimmedQuery.length > 0;
  const isSearching = trimmedQuery.length >= MIN_QUERY_LENGTH;
  const isBrowsingCategory = !isTyping && category !== "All";

  const normalizeCategory = (value: unknown) =>
    (value ?? "").toString().toLowerCase().trim();

  // When a category chip is tapped without an active search,
  // load corpus posts filtered by that category, sorted newest-to-oldest
  const loadCategoryPosts = useCallback(
    async (selectedCategory: string, forceServer = false) => {
      const requestId = ++requestRef.current;
      setLoading(true);
      setError(null);

      try {
        const corpus = await loadSearchCorpus(forceServer);
        if (requestRef.current !== requestId) return;

        const catLower = normalizeCategory(selectedCategory);
        const posts = corpus.filter(
          (p: any) => normalizeCategory(p.category) === catLower,
        );
        posts.sort((a: any, b: any) =>
          String(b.postedAt ?? "").localeCompare(String(a.postedAt ?? "")),
        );
        setResults(posts);
        setVisibleCount(RESULTS_PAGE_SIZE);
      } catch (err: any) {
        console.warn("Couldn't load category posts:", err?.message ?? err);
        if (requestRef.current !== requestId) return;
        const code = err?.code ? ` (${err.code})` : "";
        setError(`Couldn't load ${selectedCategory} news${code}. Pull down to retry.`);
      } finally {
        if (requestRef.current === requestId) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (isBrowsingCategory) {
      loadCategoryPosts(category);
    }
  }, [category, isBrowsingCategory, loadCategoryPosts]);

  // The idle screen only needs a small page of recent posts; the full corpus
  // (every published post) is loaded lazily on the first actual search.
  const loadLatest = useCallback(async (forceServer = false) => {
    setLatestLoading(true);
    try {
      const posts = await loadLatestPosts(IDLE_LATEST_COUNT, { forceServer });
      setLatestPosts(posts);
      setError(null);
    } catch (err: any) {
      console.warn("Couldn't load the latest news:", err?.message ?? err);
      const code = err?.code ? ` (${err.code})` : "";
      setError(`Couldn't load the latest news${code}. Pull down to retry.`);
    } finally {
      setLatestLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLatest();

    (async () => {
      const stored = await AsyncStorage.getItem(RECENT_KEY);
      if (!stored) return;
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setRecent(parsed.filter((item) => typeof item === "string"));
        }
      } catch (err) {
        console.warn("Couldn't read recent searches:", err);
      }
    })();
  }, [loadLatest]);

  const runSearch = useCallback(async (value: string) => {
    const requestId = ++requestRef.current;
    setLoading(true);

    try {
      const found = await searchPosts(value);
      if (requestRef.current !== requestId) return;
      setResults(found);
      setError(null);
    } catch (err: any) {
      console.warn("Search failed:", err?.message ?? err);
      if (requestRef.current !== requestId) return;
      const code = err?.code ? ` (${err.code})` : "";
      setError(`Search failed${code}. Pull down to retry.`);
    } finally {
      if (requestRef.current === requestId) setLoading(false);
    }
  }, []);

  // debounced search-as-you-type
  useEffect(() => {
    if (trimmedQuery.length < MIN_QUERY_LENGTH) {
      requestRef.current += 1;
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = setTimeout(() => runSearch(trimmedQuery), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [trimmedQuery, runSearch]);

  const rememberSearch = useCallback((value: string) => {
    const clean = value.trim();
    if (!clean) return;

    setRecent((previous) => {
      const next = [
        clean,
        ...previous.filter(
          (item) => item.toLowerCase() !== clean.toLowerCase(),
        ),
      ].slice(0, MAX_RECENT);
      void AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const submitSearch = () => {
    if (!isSearching) return;
    Keyboard.dismiss();
    rememberSearch(trimmedQuery);
    runSearch(trimmedQuery);
  };

  const clearQuery = () => {
    requestRef.current += 1;
    setQuery("");
    setResults([]);
    setLoading(false);
    setError(null);
  };

  const openPost = (post: any) => {
    if (isSearching) rememberSearch(trimmedQuery);
    navigation.navigate("PostView", { postId: post.id });
  };

  const clearRecent = () => {
    setRecent([]);
    void AsyncStorage.removeItem(RECENT_KEY);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      if (isSearching) {
        await loadSearchCorpus(true);
        await runSearch(trimmedQuery);
      } else if (isBrowsingCategory) {
        await loadCategoryPosts(category, true);
      } else {
        await loadLatest(true);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const filteredResults = useMemo(() => {
    if (category === "All") return results;
    const catLower = normalizeCategory(category);
    return results.filter((post) => normalizeCategory(post.category) === catLower);
  }, [results, category]);

  const latest = useMemo(() => {
    if (category === "All") return latestPosts;
    const catLower = normalizeCategory(category);
    return latestPosts.filter(
      (post) => normalizeCategory(post.category) === catLower,
    );
  }, [latestPosts, category]);

  // Reset pagination whenever the query, filter or result set changes.
  useEffect(() => {
    setVisibleCount(RESULTS_PAGE_SIZE);
  }, [trimmedQuery, category, results]);

  const visibleResults = useMemo(
    () => filteredResults.slice(0, visibleCount),
    [filteredResults, visibleCount],
  );

  const hasMoreResults = visibleResults.length < filteredResults.length;

  const loadMoreResults = () => {
    if ((!isTyping && !isBrowsingCategory) || !hasMoreResults) return;
    setVisibleCount((count) =>
      Math.min(count + RESULTS_PAGE_SIZE, filteredResults.length),
    );
  };

  const data = isTyping || isBrowsingCategory ? visibleResults : latest;

  const listHeader = isTyping ? (
    <View style={styles.resultsHeader}>
      <Text style={styles.resultsCount}>
        {!isSearching
          ? "Keep typing…"
          : loading
            ? "Searching…"
            : `${filteredResults.length} ${
                filteredResults.length === 1 ? "result" : "results"
              }`}
      </Text>
      <Text style={styles.resultsFor} numberOfLines={1}>
        for “{trimmedQuery}”
        {category === "All" ? "" : ` in ${category}`}
      </Text>
    </View>
  ) : (
    <View>
      {recent.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>Recent searches</Text>
            <Pressable
              onPress={clearRecent}
              hitSlop={10}
              style={styles.clearRecent}
            >
              <Trash2 color="#8a8794" size={13} />
              <Text style={styles.clearRecentText}>Clear</Text>
            </Pressable>
          </View>

          <View style={styles.recentWrap}>
            {recent.map((item) => (
              <Pressable
                key={item}
                onPress={() => {
                  setQuery(item);
                  rememberSearch(item);
                  Keyboard.dismiss();
                }}
                style={({ pressed }) => [
                  styles.recentChip,
                  pressed && styles.pressed,
                ]}
              >
                <Clock color="#8a8794" size={12} />
                <Text style={styles.recentChipText} numberOfLines={1}>
                  {item}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={[styles.sectionHead, styles.latestHead]}>
        <Text style={styles.sectionTitle}>
          {category === "All" ? "Latest news" : `Latest in ${category}`}
        </Text>
      </View>
    </View>
  );

  const listEmpty = (() => {
    if (isTyping) {
      if (!isSearching) {
        return (
          <View style={styles.state}>
            <Search color="#b9b6c2" size={34} />
            <Text style={styles.stateTitle}>Keep typing to search</Text>
            <Text style={styles.stateText}>
              Enter at least {MIN_QUERY_LENGTH} characters — a name, topic or
              source.
            </Text>
          </View>
        );
      }
      if (loading) {
        return (
          <View style={styles.state}>
            <ActivityIndicator size="small" color="#250e5e" />
          </View>
        );
      }
      if (error) {
        return (
          <View style={styles.state}>
            <Inbox color="#b9b6c2" size={34} />
            <Text style={styles.stateTitle}>Something went wrong</Text>
            <Text style={styles.stateText}>{error}</Text>
            <Pressable
              onPress={() => runSearch(trimmedQuery)}
              style={({ pressed }) => [
                styles.retryBtn,
                pressed && styles.pressed,
              ]}
            >
              <RotateCw color="#250e5e" size={14} />
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        );
      }
      return (
        <View style={styles.state}>
          <Inbox color="#b9b6c2" size={34} />
          <Text style={styles.stateTitle}>No results for “{trimmedQuery}”</Text>
          <Text style={styles.stateText}>
            Try a different keyword or category. Amharic and English both work.
          </Text>
        </View>
      );
    }

    if (isBrowsingCategory ? loading : latestLoading) {
      return (
        <View style={styles.state}>
          <ActivityIndicator size="small" color="#250e5e" />
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.state}>
          <Inbox color="#b9b6c2" size={34} />
          <Text style={styles.stateTitle}>Something went wrong</Text>
          <Text style={styles.stateText}>{error}</Text>
          <Pressable
            onPress={() =>
              isBrowsingCategory ? loadCategoryPosts(category, true) : loadLatest()
            }
            style={({ pressed }) => [
              styles.retryBtn,
              pressed && styles.pressed,
            ]}
          >
            <RotateCw color="#250e5e" size={14} />
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      );
    }

    if ((isBrowsingCategory ? filteredResults.length : latest.length) === 0) {
      return (
        <View style={styles.state}>
          <Inbox color="#b9b6c2" size={34} />
          <Text style={styles.stateTitle}>Nothing here yet</Text>
          <Text style={styles.stateText}>
            News will show up here as it gets published.
          </Text>
        </View>
      );
    }

    return null;
  })();

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.headerArea}>
        <Text style={styles.screenTitle}>Search</Text>

        <View style={styles.searchRow}>
          <View style={styles.inputContainer}>
            <Search color="#8a8794" size={18} strokeWidth={2} />
            <TextInput
              style={styles.input}
              placeholder="Search news, topics, sources…"
              placeholderTextColor="#9b98a5"
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={submitSearch}
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
            />
            {query.length > 0 ? (
              <Pressable onPress={clearQuery} hitSlop={8} style={styles.clearBtn}>
                <X color="#8a8794" size={16} strokeWidth={2} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={submitSearch}
            disabled={!isSearching}
            style={({ pressed }) => [
              styles.searchBtn,
              !isSearching && styles.searchBtnDisabled,
              pressed && isSearching && styles.pressed,
            ]}
          >
            <Search color="white" size={20} strokeWidth={2.5} />
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          keyboardShouldPersistTaps="handled"
        >
          {CATEGORIES.map((item) => {
            const active = item === category;
            return (
              <Pressable
                key={item}
                onPress={() => setCategory(item)}
                style={({ pressed }) => [
                  styles.chip,
                  active && styles.chipActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {item}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={data}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <PostCard
            post={item}
            onPress={() => openPost(item)}
            highlightQuery={isSearching ? trimmedQuery : undefined}
            timeStyle={isSearching ? "relative" : "absolute"}
          />
        )}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={
          (isTyping || isBrowsingCategory) && filteredResults.length > 0 ? (
            <Text style={styles.listFooterText}>
              {hasMoreResults
                ? `Showing ${visibleResults.length} of ${filteredResults.length}`
                : `End of results · ${filteredResults.length} ${
                    filteredResults.length === 1 ? "post" : "posts"
                  }`}
            </Text>
          ) : null
        }
        onEndReached={loadMoreResults}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshing={refreshing}
        onRefresh={onRefresh}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f5f8",
  },
  headerArea: {
    paddingHorizontal: 10,
    paddingTop: 12,
    paddingBottom: 4,
  },
  screenTitle: {
    fontSize: 30,
    lineHeight: 36,
    fontFamily: "Manrope_800ExtraBold",
    color: "#250e5e",
    letterSpacing: -0.8,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  searchRow: {
    flexDirection: "row",
    gap: 8,
  },
  inputContainer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "white",
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 46,
    borderWidth: 1,
    borderColor: "#e7e5ec",
  },
  input: {
    flex: 1,
    height: "100%",
    color: "#1a1a1a",
    fontSize: 15,
  },
  clearBtn: {
    padding: 2,
  },
  searchBtn: {
    height: 46,
    width: 46,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#250e5e",
    borderRadius: 14,
  },
  searchBtnDisabled: {
    opacity: 0.4,
  },
  chipRow: {
    gap: 8,
    paddingTop: 12,
    paddingBottom: 8,
    paddingHorizontal: 2,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#e7e5ec",
  },
  chipActive: {
    backgroundColor: "#250e5e",
    borderColor: "#250e5e",
  },
  chipText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#5b5866",
  },
  chipTextActive: {
    color: "white",
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 24,
    flexGrow: 1,
  },
  listFooterText: {
    textAlign: "center",
    fontSize: 11,
    color: "#8a8794",
    paddingVertical: 14,
  },
  resultsHeader: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 2,
  },
  resultsCount: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  resultsFor: {
    fontSize: 12,
    color: "#8a8794",
  },
  section: {
    paddingTop: 8,
    paddingBottom: 4,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 8,
  },
  latestHead: {
    paddingTop: 14,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  clearRecent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  clearRecentText: {
    fontSize: 12,
    color: "#8a8794",
  },
  recentWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 12,
  },
  recentChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#e7e5ec",
    maxWidth: 220,
  },
  recentChipText: {
    fontSize: 12,
    color: "#3f3d47",
  },
  state: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingVertical: 48,
    gap: 8,
  },
  stateTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1a1a1a",
    textAlign: "center",
    marginTop: 4,
  },
  stateText: {
    fontSize: 12,
    lineHeight: 18,
    color: "#8a8794",
    textAlign: "center",
  },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "#eeeaf6",
  },
  retryText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#250e5e",
  },
  pressed: {
    opacity: 0.85,
  },
});
