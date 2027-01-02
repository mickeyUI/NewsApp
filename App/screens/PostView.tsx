import { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { RouteProp, useNavigation, useRoute } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Share2,
  Sparkles,
} from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { doc, getDoc } from "@react-native-firebase/firestore";
import {
  useFonts,
  Manrope_500Medium,
  Manrope_700Bold,
} from "@expo-google-fonts/manrope";
import { db } from "../config/firebaseConfig";
import {
  incrementUniqueReads,
  loadRelatedPosts,
} from "../hooks/fireStoreOperations";
import { isPostSaved, toggleSavedPost } from "../hooks/savedPosts";
import {
  getPreferredLanguage,
  recordPostDwellEngagement,
  recordPostEngagement,
  setPreferredLanguage,
} from "../hooks/userPersonalization";
import { logArticleView, logShareEvent } from "../hooks/analytics";
import { useTheme } from "../hooks/themeContext";
import { RootStackParamList } from "../navigation/types";
import { FadeInView, PostViewSkeleton } from "../components/SkeletonLoader";

const serifFamily = Platform.select({
  ios: "Georgia",
  android: "serif",
  default: "serif",
});

const normalizeLanguage = (value?: string) => {
  const language = (value ?? "").toLowerCase();
  return language.startsWith("en") ? "en" : "am";
};

const formatDateTime = (dateString?: string) => {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";

  const day = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);

  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);

  return `${day} · ${time}`;
};

const readingTime = (text: string) => {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 220));
};

const formatRelative = (dateString?: string) => {
  if (!dateString) return "";
  const ts = new Date(dateString).getTime();
  if (Number.isNaN(ts)) return "";
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(new Date(ts));
};

const truncateExcerpt = (text: string, maxLen = 240) => {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
};

export default function PostView() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "PostView">>();
  const { postId } = route.params;
  const { theme } = useTheme();

  const [fontsLoaded, fontError] = useFonts({
    Manrope_500Medium,
    Manrope_700Bold,
  });

  const [post, setPost] = useState<any>(null);
  const [content, setContent] = useState("");
  const [lang, setLang] = useState<"am" | "en">("am");
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [relatedPosts, setRelatedPosts] = useState<any[]>([]);
  const [relatedSameCategory, setRelatedSameCategory] = useState(false);
  const bookmarkScale = useRef(new Animated.Value(1)).current;
  const loadedPostRef = useRef<any>(null);
  const openedAtRef = useRef<number>(0);
  const maxScrollRatioRef = useRef<number>(0);
  const dwellRecordedRef = useRef<boolean>(false);

  const flushDwell = () => {
    if (dwellRecordedRef.current || !loadedPostRef.current || !openedAtRef.current) {
      return;
    }
    dwellRecordedRef.current = true;
    const dwellMs = Date.now() - openedAtRef.current;
    void recordPostDwellEngagement(
      loadedPostRef.current,
      dwellMs,
      maxScrollRatioRef.current,
    );
  };

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background" || nextState === "inactive") {
        flushDwell();
      }
    });
    return () => sub.remove();
  }, []);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    if (!contentSize.height || contentSize.height <= 0) return;
    const ratio = (contentOffset.y + layoutMeasurement.height) / contentSize.height;
    if (ratio > maxScrollRatioRef.current) {
      maxScrollRatioRef.current = Math.min(1, Math.max(0, ratio));
    }
  };

  useEffect(() => {
    let alive = true;
    loadedPostRef.current = null;
    openedAtRef.current = 0;
    maxScrollRatioRef.current = 0;
    dwellRecordedRef.current = false;
    setLoading(true);
    setError(null);
    setRelatedPosts([]);
    setRelatedSameCategory(false);

    const loadPost = async () => {
      try {
        const [snapshot, alreadySaved, savedLang] = await Promise.all([
          getDoc(doc(db, "posts", postId)),
          isPostSaved(postId),
          getPreferredLanguage(),
        ]);

        if (!alive) return;

        if (!snapshot.exists()) {
          setError("This article isn't available anymore.");
          return;
        }

        const data: any = snapshot.data();
        const amharic = data.textAm || data.originalText || "";
        const english = data.textEn || data.originalText || "";
        const fallbackLang = normalizeLanguage(data.originalLanguage);
        const initialLang =
          savedLang === "en" && english
            ? "en"
            : savedLang === "am" && amharic
              ? "am"
              : fallbackLang;

        const fullPost = { id: postId, ...data };
        loadedPostRef.current = fullPost;
        openedAtRef.current = Date.now();
        setPost(fullPost);
        setLang(initialLang);
        setContent(initialLang === "en" ? english : amharic);
        setSaved(alreadySaved);
        // Light open signal; dwell/scroll depth adds the real engagement weight
        void recordPostEngagement(fullPost, 0.25);
        void logArticleView(postId, data.category);

        // Fetch related stories non-blocking after the main article renders
        void loadRelatedPosts(fullPost, 3)
          .then(({ posts, sameCategoryOnly }) => {
            if (!alive) return;
            setRelatedPosts(posts);
            setRelatedSameCategory(sameCategoryOnly);
          })
          .catch(() => {
            // Keep reader clean if offline or unavailable
          });
      } catch (err) {
        console.error("Failed to load post:", err);
        if (alive) setError("Couldn't load this article.");
      } finally {
        if (alive) setLoading(false);
      }
    };

    loadPost();
    void incrementUniqueReads(postId).catch((err) =>
      console.warn("Couldn't record a read:", err),
    );

    return () => {
      alive = false;
      flushDwell();
    };
  }, [postId]);

  const amharicText = post?.textAm || post?.originalText || "";
  const englishText = post?.textEn || post?.originalText || "";
  const canToggle = Boolean(
    amharicText && englishText && amharicText !== englishText,
  );
  const showingEnglish = lang === "en";

  const toggleLanguage = () => {
    if (!canToggle) return;

    if (showingEnglish) {
      setContent(amharicText);
      setLang("am");
      void setPreferredLanguage("am");
    } else {
      setContent(englishText);
      setLang("en");
      void setPreferredLanguage("en");
    }
  };

  const handleShare = async () => {
    if (!post) return;

    const headline = (post.summarizedText || "").trim();
    const excerpt = truncateExcerpt(content, 240);
    const parts: string[] = [];
    if (headline) parts.push(headline);
    if (excerpt && excerpt !== headline) parts.push(excerpt);
    parts.push("**Install app**- https://newsapp-9d962.firebaseapp.com");

    try {
      const result = await Share.share({
        title: headline || source,
        message: parts.join("\n\n"),
      });

      if (result.action === Share.sharedAction) {
        void logShareEvent(postId, post.category);
        void recordPostEngagement(post, 2);
      }
    } catch (err) {
      console.warn("Failed to share article:", err);
    }
  };

  const handleBookmark = async () => {
    if (!post) return;
    Animated.sequence([
      Animated.spring(bookmarkScale, {
        toValue: 1.25,
        speed: 40,
        bounciness: 10,
        useNativeDriver: true,
      }),
      Animated.spring(bookmarkScale, {
        toValue: 1,
        speed: 28,
        bounciness: 6,
        useNativeDriver: true,
      }),
    ]).start();
    const next = await toggleSavedPost(post);
    setSaved(next);
  };

  const kicker = useMemo(() => {
    if (!post) return "";
    if (post.isBreaking) return "Breaking news";
    return post.category || "News";
  }, [post]);

  const source =
    post && post.channelSource && post.channelSource !== "unknown"
      ? post.channelSource
      : post?.channelUsername || "News";

  const byline = post?.channelUsername || source;

  const minutes = readingTime(content);

  if (loading || (!fontsLoaded && !fontError)) {
    return (
      <SafeAreaView
        style={[styles.safe, { backgroundColor: theme.background }]}
        edges={["top", "bottom"]}
      >
        <PostViewSkeleton />
      </SafeAreaView>
    );
  }

  if (error || !post) {
    return (
      <SafeAreaView
        style={[styles.safe, { backgroundColor: theme.background }]}
      >
        <View
          style={[
            styles.header,
            {
              backgroundColor: theme.surfaceAlt,
              borderBottomColor: theme.border,
            },
          ]}
        >
          <Pressable
            onPress={() => navigation.goBack()}
            style={[
              styles.iconBtn,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
            hitSlop={8}
          >
            <ArrowLeft color={theme.icon} size={20} strokeWidth={2.2} />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={[styles.headerSource, { color: theme.textSecondary }]}>
              Article
            </Text>
          </View>
          <View style={styles.iconBtnPlaceholder} />
        </View>

        <View style={styles.centered}>
          <Text style={[styles.errorTitle, { color: theme.text }]}>
            {error ?? "Article not found"}
          </Text>
          <Pressable
            onPress={() => navigation.goBack()}
            style={[styles.retryBtn, { backgroundColor: theme.accentSoft }]}
          >
            <Text style={[styles.retryText, { color: theme.accentText }]}>
              Go back
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.surface }]}
      edges={["top", "bottom"]}
    >
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.surfaceAlt,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <Pressable
          onPress={() => navigation.goBack()}
          style={[
            styles.iconBtn,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
          hitSlop={8}
          accessibilityLabel="Go back"
        >
          <ArrowLeft color={theme.icon} size={20} strokeWidth={2.2} />
        </Pressable>

        <View style={styles.headerCenter}>
          <Text
            style={[styles.headerSource, { color: theme.textSecondary }]}
            numberOfLines={1}
          >
            {source}
          </Text>
          <Text
            style={[styles.headerCategory, { color: theme.textMuted }]}
            numberOfLines={1}
          >
            {post.category || "News"}
          </Text>
        </View>

        <Pressable
          onPress={handleBookmark}
          style={[
            styles.iconBtn,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
          hitSlop={8}
          accessibilityLabel={saved ? "Remove from saved" : "Save article"}
        >
          <Animated.View style={{ transform: [{ scale: bookmarkScale }] }}>
            <Bookmark
              color={theme.icon}
              size={18}
              strokeWidth={2}
              fill={saved ? theme.icon : "transparent"}
            />
          </Animated.View>
        </Pressable>
      </View>

      <ScrollView
        style={[styles.scroll, { backgroundColor: theme.background }]}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={400}
      >
        <FadeInView duration={260} offsetY={8}>
          <View style={styles.kickerRow}>
            <Text style={[styles.kicker, { color: theme.kicker }]}>
              {kicker}
            </Text>
            <Text style={[styles.readTime, { color: theme.textMuted }]}>
              {minutes} min read
            </Text>
          </View>

          <Text style={[styles.headline, { color: theme.text }]}>
            {post.summarizedText}
          </Text>

          <View style={styles.bylineRow}>
            <Text
              style={[styles.byline, { color: theme.text }]}
              numberOfLines={1}
            >
              {byline}
            </Text>
            <Text style={[styles.datetime, { color: theme.textMuted }]}>
              {formatDateTime(post.postedAt ?? post.scrapedAt)}
            </Text>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          {post.headerImage ? (
            <Image
              source={{ uri: post.headerImage }}
              resizeMode="cover"
              style={[styles.image, { backgroundColor: theme.thumbnailBg }]}
            />
          ) : null}

          <Text style={[styles.body, { color: theme.textBody }]}>
            {content}
          </Text>

          {relatedPosts.length > 0 ? (
            <View style={styles.relatedSection}>
              <View
                style={[
                  styles.relatedDivider,
                  { backgroundColor: theme.borderSubtle },
                ]}
              />
              <Text style={[styles.relatedHeading, { color: theme.text }]}>
                {relatedSameCategory && post.category
                  ? `More in ${post.category}`
                  : "More news"}
              </Text>

              {relatedPosts.map((item, index) => {
                const itemSource =
                  item.channelSource && item.channelSource !== "unknown"
                    ? item.channelSource
                    : item.channelUsername || "News";
                const itemTime = formatRelative(
                  item.postedAt ?? item.scrapedAt,
                );
                const itemHeadline =
                  item.summarizedText || item.originalText || "";

                return (
                  <Pressable
                    key={item.id}
                    onPress={() =>
                      navigation.push("PostView", { postId: item.id })
                    }
                    style={({ pressed }) => [
                      styles.relatedRow,
                      index > 0 && [
                        styles.relatedRowBorder,
                        { borderTopColor: theme.divider },
                      ],
                      pressed && styles.relatedRowPressed,
                    ]}
                  >
                    <View style={styles.relatedBody}>
                      <Text
                        style={[
                          styles.relatedMeta,
                          { color: theme.textSubtle },
                        ]}
                        numberOfLines={1}
                      >
                        {itemSource}
                        {itemTime ? ` · ${itemTime}` : ""}
                      </Text>
                      <Text
                        style={[styles.relatedTitle, { color: theme.text }]}
                        numberOfLines={2}
                      >
                        {itemHeadline}
                      </Text>
                    </View>

                    {item.headerImage ? (
                      <Image
                        source={{ uri: item.headerImage }}
                        resizeMode="cover"
                        style={[
                          styles.relatedThumb,
                          { backgroundColor: theme.thumbnailBg },
                        ]}
                      />
                    ) : (
                      <ChevronRight color={theme.iconMuted} size={16} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </FadeInView>
      </ScrollView>

      <View
        style={[
          styles.footer,
          { backgroundColor: theme.surface, borderTopColor: theme.border },
        ]}
      >
        <Pressable
          onPress={() => navigation.goBack()}
          style={[
            styles.footerBtn,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
          accessibilityLabel="Go back"
        >
          <ChevronLeft color={theme.icon} size={20} strokeWidth={2.2} />
        </Pressable>

        <Pressable
          onPress={toggleLanguage}
          disabled={!canToggle}
          style={[
            styles.summaryBtn,
            {
              backgroundColor: canToggle
                ? theme.primaryBtn
                : theme.primaryBtnDisabled,
            },
          ]}
        >
          <Sparkles color="#ffffff" size={16} strokeWidth={2} />
          <Text style={styles.summaryText}>
            {showingEnglish ? "Show Amharic" : "Show English"}
          </Text>
        </Pressable>

        <Pressable
          onPress={handleShare}
          style={({ pressed }) => [
            styles.footerBtn,
            { backgroundColor: theme.surface, borderColor: theme.border },
            pressed && { backgroundColor: theme.pressed },
          ]}
          accessibilityLabel="Share article"
        >
          <Share2 color={theme.icon} size={18} strokeWidth={2.2} />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 12,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#111827",
    textAlign: "center",
  },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: "#eeeaf6",
  },
  retryText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#250e5e",
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#f7f7f8",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e5ea",
  },
  headerCenter: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 8,
    gap: 1,
  },
  headerSource: {
    fontFamily: "Manrope_700Bold",
    fontSize: 12,
    color: "#374151",
    maxWidth: "100%",
  },
  headerCategory: {
    fontFamily: "Manrope_500Medium",
    fontSize: 11,
    color: "#6b7280",
    maxWidth: "100%",
  },
  iconBtn: {
    height: 36,
    width: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e5e5ea",
  },
  iconBtnPlaceholder: {
    height: 36,
    width: 36,
  },

  scroll: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
  },
  kickerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  kicker: {
    fontFamily: "Manrope_700Bold",
    fontSize: 11,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: "#b45309",
    flexShrink: 1,
  },
  readTime: {
    fontFamily: "Manrope_500Medium",
    fontSize: 12,
    color: "#6b7280",
  },
  headline: {
    fontFamily: serifFamily,
    fontWeight: "700",
    fontSize: 29,
    lineHeight: 36,
    color: "#111827",
    marginBottom: 14,
  },
  bylineRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  byline: {
    flexShrink: 1,
    fontFamily: "Manrope_700Bold",
    fontSize: 12,
    color: "#111827",
  },
  datetime: {
    fontFamily: "Manrope_500Medium",
    fontSize: 12,
    color: "#6b7280",
  },
  divider: {
    height: 1,
    backgroundColor: "#e5e5ea",
    marginTop: 12,
    marginBottom: 16,
  },
  image: {
    width: "100%",
    height: 210,
    borderRadius: 12,
    backgroundColor: "#f1f1f3",
    marginBottom: 18,
  },
  body: {
    fontFamily: serifFamily,
    fontSize: 17,
    lineHeight: 31,
    color: "#1f2937",
  },

  relatedSection: {
    marginTop: 28,
  },
  relatedDivider: {
    height: 1,
    backgroundColor: "#eceaf2",
    marginBottom: 18,
  },
  relatedHeading: {
    fontFamily: "Manrope_700Bold",
    fontSize: 16,
    color: "#111827",
    marginBottom: 6,
  },
  relatedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  relatedRowBorder: {
    borderTopWidth: 1,
    borderTopColor: "#f0eef5",
  },
  relatedRowPressed: {
    opacity: 0.72,
  },
  relatedBody: {
    flex: 1,
    gap: 4,
  },
  relatedMeta: {
    fontSize: 11,
    color: "#8a8794",
  },
  relatedTitle: {
    fontFamily: "Manrope_700Bold",
    fontSize: 14,
    lineHeight: 20,
    color: "#111827",
  },
  relatedThumb: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: "#f3f2f7",
  },

  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e5e5ea",
  },
  footerBtn: {
    height: 44,
    width: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e5e5ea",
  },
  footerBtnPressed: {
    backgroundColor: "#f6f5f8",
  },
  summaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#1d4ed8",
  },
  summaryBtnDisabled: {
    backgroundColor: "#9aa6c9",
  },
  summaryText: {
    fontFamily: "Manrope_700Bold",
    fontSize: 14,
    color: "#ffffff",
  },
});
