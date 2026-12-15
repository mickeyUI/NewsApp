import { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Image,
  Platform,
  Pressable,
  ScrollView,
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
  RotateCw,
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
import { incrementUniqueReads } from "../hooks/fireStoreOperations";
import { isPostSaved, toggleSavedPost } from "../hooks/savedPosts";
import {
  getPreferredLanguage,
  recordPostEngagement,
  setPreferredLanguage,
} from "../hooks/userPersonalization";
import { logArticleView } from "../hooks/analytics";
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

export default function PostView() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "PostView">>();
  const { postId } = route.params;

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
  const bookmarkScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let alive = true;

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
        setPost(fullPost);
        setLang(initialLang);
        setContent(initialLang === "en" ? english : amharic);
        setSaved(alreadySaved);
        void recordPostEngagement(fullPost, 1);
        void logArticleView(postId, data.category);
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
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <PostViewSkeleton />
      </SafeAreaView>
    );
  }

  if (error || !post) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={styles.iconBtn}
            hitSlop={8}
          >
            <ArrowLeft color="#111827" size={20} strokeWidth={2.2} />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={styles.headerSource}>Article</Text>
          </View>
          <View style={styles.iconBtnPlaceholder} />
        </View>

        <View style={styles.centered}>
          <Text style={styles.errorTitle}>{error ?? "Article not found"}</Text>
          <Pressable
            onPress={() => navigation.goBack()}
            style={styles.retryBtn}
          >
            <Text style={styles.retryText}>Go back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.iconBtn}
          hitSlop={8}
          accessibilityLabel="Go back"
        >
          <ArrowLeft color="#111827" size={20} strokeWidth={2.2} />
        </Pressable>

        <View style={styles.headerCenter}>
          <Text style={styles.headerSource} numberOfLines={1}>
            {source}
          </Text>
          <Text style={styles.headerCategory} numberOfLines={1}>
            {post.category || "News"}
          </Text>
        </View>

        <Pressable
          onPress={handleBookmark}
          style={styles.iconBtn}
          hitSlop={8}
          accessibilityLabel={saved ? "Remove from saved" : "Save article"}
        >
          <Animated.View style={{ transform: [{ scale: bookmarkScale }] }}>
            <Bookmark
              color="#111827"
              size={18}
              strokeWidth={2}
              fill={saved ? "#111827" : "transparent"}
            />
          </Animated.View>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <FadeInView duration={260} offsetY={8}>
        <View style={styles.kickerRow}>
          <Text style={styles.kicker}>{kicker}</Text>
          <Text style={styles.readTime}>{minutes} min read</Text>
        </View>

        <Text style={styles.headline}>{post.summarizedText}</Text>

        <View style={styles.bylineRow}>
          <Text style={styles.byline} numberOfLines={1}>
            {byline}
          </Text>
          <Text style={styles.datetime}>{formatDateTime(post.postedAt ?? post.scrapedAt)}</Text>
        </View>

        <View style={styles.divider} />

        {post.headerImage ? (
          <Image
            source={{ uri: post.headerImage }}
            resizeMode="cover"
            style={styles.image}
          />
        ) : null}

        <Text style={styles.body}>{content}</Text>
        </FadeInView>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.footerBtn}
          accessibilityLabel="Go back"
        >
          <ChevronLeft color="#111827" size={20} strokeWidth={2.2} />
        </Pressable>

        <Pressable
          onPress={toggleLanguage}
          disabled={!canToggle}
          style={[styles.summaryBtn, !canToggle && styles.summaryBtnDisabled]}
        >
          <Sparkles color="#ffffff" size={16} strokeWidth={2} />
          <Text style={styles.summaryText}>
            {showingEnglish ? "Show Amharic" : "Show English"}
          </Text>
        </Pressable>

        <Pressable
          onPress={toggleLanguage}
          disabled={!canToggle}
          style={[styles.footerBtn, !canToggle && styles.footerBtnDisabled]}
          accessibilityLabel="Switch article language"
        >
          <RotateCw color="#111827" size={18} strokeWidth={2.2} />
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
  footerBtnDisabled: {
    opacity: 0.4,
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
