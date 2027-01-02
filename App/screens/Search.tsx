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
import {
  ArrowUpLeft,
  Clock,
  Inbox,
  RotateCw,
  Search,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react-native";
import { useFonts, Manrope_800ExtraBold } from "@expo-google-fonts/manrope";
import {
  getPopularSearchSuggestions,
  loadLatestPosts,
  loadSearchCorpus,
  recordSearchQueryCount,
  searchPosts,
} from "../hooks/fireStoreOperations";
import { logSearchEvent } from "../hooks/analytics";
import {
  recordCategoryBrowse,
  recordSearchIntent,
} from "../hooks/userPersonalization";
import { useTheme } from "../hooks/themeContext";
import PostCard from "../components/PostCard";
import { FeedSkeletonList } from "../components/SkeletonLoader";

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
  const { theme } = useTheme();
  useFonts({ Manrope_800ExtraBold });

  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [latestPosts, setLatestPosts] = useState<any[]>([]);
  const [category, setCategory] = useState("All");
  const [recent, setRecent] = useState<string[]>([]);
  const [popularTerms, setPopularTerms] = useState<
    { term: string; score: number }[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [latestLoading, setLatestLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(RESULTS_PAGE_SIZE);

  const requestRef = useRef(0);
  const trimmedQuery = query.trim();
  const isTyping = trimmedQuery.length > 0;
  const canSubmit = trimmedQuery.length >= MIN_QUERY_LENGTH;
  const hasSubmittedSearch = submittedQuery.length >= MIN_QUERY_LENGTH;
  const isShowingSuggestions = isTyping && !hasSubmittedSearch;
  const isBrowsingCategory =
    !isTyping && !hasSubmittedSearch && category !== "All";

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
        setError(
          `Couldn't load ${selectedCategory} news${code}. Pull down to retry.`,
        );
      } finally {
        if (requestRef.current === requestId) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (isBrowsingCategory) {
      void recordCategoryBrowse(category);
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
      const [stored, popular] = await Promise.all([
        AsyncStorage.getItem(RECENT_KEY),
        getPopularSearchSuggestions(),
      ]);
      setPopularTerms(popular);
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
      if (found.length > 0) {
        void recordSearchIntent(found);
      }
      const refreshedPopular = await getPopularSearchSuggestions();
      if (requestRef.current === requestId) {
        setPopularTerms(refreshedPopular);
      }
    } catch (err: any) {
      console.warn("Search failed:", err?.message ?? err);
      if (requestRef.current !== requestId) return;
      const code = err?.code ? ` (${err.code})` : "";
      setError(`Search failed${code}. Pull down to retry.`);
    } finally {
      if (requestRef.current === requestId) setLoading(false);
    }
  }, []);

  const rememberSearch = useCallback((value: string) => {
    const clean = value.trim();
    if (!clean) return;

    void recordSearchQueryCount(clean);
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

  const submitSearch = (overrideQuery?: string) => {
    const target = (overrideQuery ?? trimmedQuery).trim();
    if (target.length < MIN_QUERY_LENGTH) return;
    Keyboard.dismiss();
    if (category !== "All") setCategory("All");
    setQuery(target);
    setSubmittedQuery(target);
    rememberSearch(target);
    void logSearchEvent(target);
    void runSearch(target);
  };

  const clearQuery = () => {
    requestRef.current += 1;
    setQuery("");
    setSubmittedQuery("");
    setResults([]);
    setLoading(false);
    setError(null);
  };

  const openPost = useCallback(
    (post: any) => {
      if (hasSubmittedSearch) rememberSearch(submittedQuery);
      navigation.navigate("PostView", { postId: post.id });
    },
    [hasSubmittedSearch, navigation, rememberSearch, submittedQuery],
  );

  const renderPostItem = useCallback(
    ({ item }: { item: any }) => (
      <PostCard
        post={item}
        onPress={() => openPost(item)}
        timeStyle={hasSubmittedSearch ? "relative" : "absolute"}
      />
    ),
    [hasSubmittedSearch, openPost],
  );

  const clearRecent = () => {
    setRecent([]);
    void AsyncStorage.removeItem(RECENT_KEY);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      if (hasSubmittedSearch) {
        await loadSearchCorpus(true);
        await runSearch(submittedQuery);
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
    return results.filter(
      (post) => normalizeCategory(post.category) === catLower,
    );
  }, [results, category]);

  const latest = useMemo(() => {
    if (category === "All") return latestPosts;
    const catLower = normalizeCategory(category);
    return latestPosts.filter(
      (post) => normalizeCategory(post.category) === catLower,
    );
  }, [latestPosts, category]);

  const suggestions = useMemo(() => {
    if (!isShowingSuggestions) return [];
    const lower = trimmedQuery.toLowerCase();
    const seen = new Set<string>();
    const combined: { term: string; score: number; isRecent: boolean }[] = [];

    for (const item of recent) {
      const key = item.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push({ term: item, score: 1000, isRecent: true });
    }

    for (const item of popularTerms) {
      const key = item.term.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push({ term: item.term, score: item.score, isRecent: false });
    }

    const ranked = combined
      .map((entry) => {
        const t = entry.term.toLowerCase();
        let tier = 0;
        if (t.startsWith(lower)) tier = 3;
        else if (t.includes(` ${lower}`)) tier = 2;
        else if (t.includes(lower)) tier = 1;
        return { ...entry, tier };
      })
      .filter((entry) => entry.tier > 0)
      .sort((a, b) => {
        if (b.tier !== a.tier) return b.tier - a.tier;
        return b.score - a.score;
      });

    return ranked.slice(0, 8);
  }, [isShowingSuggestions, popularTerms, recent, trimmedQuery]);

  // Reset pagination whenever the query, filter or result set changes.
  useEffect(() => {
    setVisibleCount(RESULTS_PAGE_SIZE);
  }, [submittedQuery, category, results]);

  const visibleResults = useMemo(
    () => filteredResults.slice(0, visibleCount),
    [filteredResults, visibleCount],
  );

  const hasMoreResults = visibleResults.length < filteredResults.length;

  const loadMoreResults = () => {
    if ((!hasSubmittedSearch && !isBrowsingCategory) || !hasMoreResults) return;
    setVisibleCount((count) =>
      Math.min(count + RESULTS_PAGE_SIZE, filteredResults.length),
    );
  };

  const data =
    hasSubmittedSearch || isBrowsingCategory ? visibleResults : latest;

  const listHeader = hasSubmittedSearch ? (
    <View style={styles.resultsHeader}>
      <Text style={[styles.resultsCount, { color: theme.text }]}>
        {loading
          ? "Searching…"
          : `${filteredResults.length} ${
              filteredResults.length === 1 ? "result" : "results"
            }`}
      </Text>
      <Text
        style={[styles.resultsFor, { color: theme.textSubtle }]}
        numberOfLines={1}
      >
        for “{submittedQuery}”{category === "All" ? "" : ` in ${category}`}
      </Text>
    </View>
  ) : (
    <View>
      {recent.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Recent searches
            </Text>
            <Pressable
              onPress={clearRecent}
              hitSlop={10}
              style={styles.clearRecent}
            >
              <Trash2 color={theme.iconMuted} size={13} />
              <Text
                style={[styles.clearRecentText, { color: theme.textSubtle }]}
              >
                Clear
              </Text>
            </Pressable>
          </View>

          <View style={styles.recentWrap}>
            {recent.map((item) => (
              <Pressable
                key={item}
                onPress={() => submitSearch(item)}
                style={({ pressed }) => [
                  styles.recentChip,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Clock color={theme.iconMuted} size={12} />
                <Text
                  style={[
                    styles.recentChipText,
                    { color: theme.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {item}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={[styles.sectionHead, styles.latestHead]}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          {category === "All" ? "Latest news" : `Latest in ${category}`}
        </Text>
      </View>
    </View>
  );

  const listEmpty = (() => {
    if (hasSubmittedSearch) {
      if (loading) {
        return <FeedSkeletonList count={3} />;
      }
      if (error) {
        return (
          <View style={styles.state}>
            <Inbox color={theme.placeholder} size={34} />
            <Text style={[styles.stateTitle, { color: theme.text }]}>
              Something went wrong
            </Text>
            <Text style={[styles.stateText, { color: theme.textSubtle }]}>
              {error}
            </Text>
            <Pressable
              onPress={() => runSearch(submittedQuery)}
              style={({ pressed }) => [
                styles.retryBtn,
                { backgroundColor: theme.accentSoft },
                pressed && styles.pressed,
              ]}
            >
              <RotateCw color={theme.accentText} size={14} />
              <Text style={[styles.retryText, { color: theme.accentText }]}>
                Retry
              </Text>
            </Pressable>
          </View>
        );
      }
      return (
        <View style={styles.state}>
          <Inbox color={theme.placeholder} size={34} />
          <Text style={[styles.stateTitle, { color: theme.text }]}>
            No results for “{submittedQuery}”
          </Text>
          <Text style={[styles.stateText, { color: theme.textSubtle }]}>
            Try a different keyword or category. Amharic and English both work.
          </Text>
        </View>
      );
    }

    if (isBrowsingCategory ? loading : latestLoading) {
      return <FeedSkeletonList count={3} />;
    }

    if (error) {
      return (
        <View style={styles.state}>
          <Inbox color={theme.placeholder} size={34} />
          <Text style={[styles.stateTitle, { color: theme.text }]}>
            Something went wrong
          </Text>
          <Text style={[styles.stateText, { color: theme.textSubtle }]}>
            {error}
          </Text>
          <Pressable
            onPress={() =>
              isBrowsingCategory
                ? loadCategoryPosts(category, true)
                : loadLatest()
            }
            style={({ pressed }) => [
              styles.retryBtn,
              { backgroundColor: theme.accentSoft },
              pressed && styles.pressed,
            ]}
          >
            <RotateCw color={theme.accentText} size={14} />
            <Text style={[styles.retryText, { color: theme.accentText }]}>
              Retry
            </Text>
          </Pressable>
        </View>
      );
    }

    if ((isBrowsingCategory ? filteredResults.length : latest.length) === 0) {
      return (
        <View style={styles.state}>
          <Inbox color={theme.placeholder} size={34} />
          <Text style={[styles.stateTitle, { color: theme.text }]}>
            Nothing here yet
          </Text>
          <Text style={[styles.stateText, { color: theme.textSubtle }]}>
            News will show up here as it gets published.
          </Text>
        </View>
      );
    }

    return null;
  })();

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
      edges={["top"]}
    >
      <View style={styles.headerArea}>
        <Text style={[styles.screenTitle, { color: theme.accent }]}>
          Search
        </Text>

        <View style={styles.searchRow}>
          <View
            style={[
              styles.inputContainer,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Search color={theme.iconMuted} size={18} strokeWidth={2} />
            <TextInput
              style={[styles.input, { color: theme.text }]}
              placeholder="Search news, topics, sources…"
              placeholderTextColor={theme.placeholder}
              value={query}
              onChangeText={(text) => {
                setQuery(text);
                if (submittedQuery) setSubmittedQuery("");
                if (text.trim().length > 0 && category !== "All") {
                  setCategory("All");
                }
              }}
              onSubmitEditing={() => submitSearch()}
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
            />
            {query.length > 0 ? (
              <Pressable
                onPress={clearQuery}
                hitSlop={8}
                style={styles.clearBtn}
              >
                <X color={theme.iconMuted} size={16} strokeWidth={2} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={() => submitSearch()}
            disabled={!canSubmit}
            style={({ pressed }) => [
              styles.searchBtn,
              { backgroundColor: theme.accent },
              !canSubmit && styles.searchBtnDisabled,
              pressed && canSubmit && styles.pressed,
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
                onPress={() => {
                  if (query || submittedQuery) {
                    requestRef.current += 1;
                    setQuery("");
                    setSubmittedQuery("");
                    setResults([]);
                    setError(null);
                  }
                  setCategory(item);
                }}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: active ? theme.accent : theme.surface,
                    borderColor: active ? theme.accent : theme.border,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? "#FFFFFF" : theme.textSecondary },
                  ]}
                >
                  {item}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {isShowingSuggestions ? (
        <FlatList
          style={styles.list}
          contentContainerStyle={styles.suggestionsContent}
          data={suggestions}
          keyExtractor={(item) => item.term}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const lowerTerm = item.term.toLowerCase();
            const lowerQuery = trimmedQuery.toLowerCase();
            const matchIdx = lowerTerm.indexOf(lowerQuery);
            const before = matchIdx > 0 ? item.term.slice(0, matchIdx) : "";
            const match =
              matchIdx >= 0
                ? item.term.slice(matchIdx, matchIdx + trimmedQuery.length)
                : "";
            const after =
              matchIdx >= 0
                ? item.term.slice(matchIdx + trimmedQuery.length)
                : item.term;

            return (
              <Pressable
                onPress={() => submitSearch(item.term)}
                style={({ pressed }) => [
                  styles.suggestionRow,
                  {
                    backgroundColor: theme.surface,
                    borderBottomColor: theme.borderSubtle,
                  },
                  pressed && styles.pressed,
                ]}
              >
                {item.isRecent ? (
                  <Clock color={theme.iconMuted} size={16} />
                ) : (
                  <TrendingUp color={theme.accent} size={16} />
                )}

                <Text
                  style={[
                    styles.suggestionText,
                    { color: theme.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {before}
                  <Text
                    style={[styles.suggestionMatch, { color: theme.text }]}
                  >
                    {match}
                  </Text>
                  {after}
                </Text>

                <Pressable
                  onPress={(event) => {
                    event.stopPropagation();
                    setQuery(item.term);
                  }}
                  hitSlop={10}
                  style={styles.fillBtn}
                  accessibilityLabel={`Fill ${item.term}`}
                >
                  <ArrowUpLeft color={theme.iconMuted} size={16} />
                </Pressable>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.state}>
              <Search color={theme.placeholder} size={32} />
              <Text style={[styles.stateTitle, { color: theme.text }]}>
                Press search to find “{trimmedQuery}”
              </Text>
              <Text style={[styles.stateText, { color: theme.textSubtle }]}>
                Tap the search button or keyboard Search key to see matching
                stories.
              </Text>
            </View>
          }
        />
      ) : (
        <FlatList
          style={styles.list}
          contentContainerStyle={styles.listContent}
          data={data}
          keyExtractor={(item) => item.id}
          renderItem={renderPostItem}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={5}
          removeClippedSubviews={true}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={listEmpty}
          ListFooterComponent={
            (hasSubmittedSearch || isBrowsingCategory) &&
            filteredResults.length > 0 ? (
              <Text
                style={[styles.listFooterText, { color: theme.textSubtle }]}
              >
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
      )}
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
    backgroundColor: "#2b0f5c",
    borderRadius: 24,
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
  suggestionsContent: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 24,
    flexGrow: 1,
  },
  suggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eceaf2",
    backgroundColor: "#ffffff",
  },
  suggestionText: {
    flex: 1,
    fontSize: 15,
    color: "#4b5563",
  },
  suggestionMatch: {
    fontWeight: "700",
    color: "#111827",
  },
  fillBtn: {
    padding: 4,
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
