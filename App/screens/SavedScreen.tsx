import { useCallback, useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { ArrowLeft, Bookmark } from "lucide-react-native";
import { useFonts, Manrope_800ExtraBold } from "@expo-google-fonts/manrope";
import { getSavedPosts } from "../hooks/savedPosts";
import { useTheme } from "../hooks/themeContext";
import PostCard from "../components/PostCard";
import { FeedSkeletonList } from "../components/SkeletonLoader";

export default function SavedScreen() {
  const navigation = useNavigation<any>();
  const { theme } = useTheme();
  useFonts({ Manrope_800ExtraBold });

  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let alive = true;

      (async () => {
        const saved = await getSavedPosts();
        if (!alive) return;
        setPosts(saved);
        setLoading(false);
      })();

      return () => {
        alive = false;
      };
    }, []),
  );

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
      edges={["top"]}
    >
      <View style={[styles.header, { backgroundColor: theme.background }]}>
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

        <View style={styles.titleWrap}>
          <Text style={[styles.title, { color: theme.text }]}>Saved</Text>
          <Text style={[styles.subtitle, { color: theme.textSubtle }]}>
            {posts.length} {posts.length === 1 ? "article" : "articles"}
          </Text>
        </View>

        <View style={styles.iconBtnPlaceholder} />
      </View>

      {loading ? (
        <FeedSkeletonList count={3} style={styles.listContent} />
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => (
            <PostCard
              post={item}
              onPress={() =>
                navigation.navigate("PostView", { postId: item.id })
              }
            />
          )}
          ListEmptyComponent={
            <View style={styles.centered}>
              <Bookmark color={theme.placeholder} size={34} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                Nothing saved yet
              </Text>
              <Text style={[styles.emptyText, { color: theme.textSubtle }]}>
                Tap the bookmark on any article to keep it here for later.
              </Text>
            </View>
          }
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
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: "#f6f5f8",
  },
  titleWrap: {
    flex: 1,
    alignItems: "center",
    gap: 1,
  },
  title: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 17,
    color: "#111827",
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 11,
    color: "#8a8794",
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
  listContent: {
    paddingTop: 6,
    paddingBottom: 24,
    flexGrow: 1,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingVertical: 48,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#111827",
    textAlign: "center",
  },
  emptyText: {
    fontSize: 12,
    lineHeight: 18,
    color: "#8a8794",
    textAlign: "center",
  },
});
