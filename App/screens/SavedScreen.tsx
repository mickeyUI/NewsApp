import { useCallback, useState } from "react";
import {
  ActivityIndicator,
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
import PostCard from "../components/PostCard";

export default function SavedScreen() {
  const navigation = useNavigation<any>();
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
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.iconBtn}
          hitSlop={8}
          accessibilityLabel="Go back"
        >
          <ArrowLeft color="#111827" size={20} strokeWidth={2.2} />
        </Pressable>

        <View style={styles.titleWrap}>
          <Text style={styles.title}>Saved</Text>
          <Text style={styles.subtitle}>
            {posts.length} {posts.length === 1 ? "article" : "articles"}
          </Text>
        </View>

        <View style={styles.iconBtnPlaceholder} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="small" color="#250e5e" />
        </View>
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
              <Bookmark color="#b9b6c2" size={34} />
              <Text style={styles.emptyTitle}>Nothing saved yet</Text>
              <Text style={styles.emptyText}>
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
