import AsyncStorage from "@react-native-async-storage/async-storage";
import { recordPostEngagement } from "./userPersonalization";

// Saved posts are stored as snapshots so the Saved screen works offline and
// doesn't need one Firestore read per bookmark. The full document is kept on
// purpose: PostCard needs the title, image, metrics and source.
const SAVED_KEY = "savedPosts";

export const getSavedPosts = async (): Promise<any[]> => {
  try {
    const raw = await AsyncStorage.getItem(SAVED_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (post) => post && typeof post.id === "string" && post.id.length > 0,
    );
  } catch (error) {
    console.warn("Couldn't read saved posts:", error);
    return [];
  }
};

export const isPostSaved = async (id: string): Promise<boolean> => {
  if (!id) return false;
  const posts = await getSavedPosts();
  return posts.some((post) => post.id === id);
};

/** Adds or removes a post snapshot. Resolves with the new saved state. */
export const toggleSavedPost = async (post: any): Promise<boolean> => {
  if (!post?.id) return false;

  const posts = await getSavedPosts();
  const exists = posts.some((item) => item.id === post.id);

  const next = exists
    ? posts.filter((item) => item.id !== post.id)
    : [post, ...posts];

  await AsyncStorage.setItem(SAVED_KEY, JSON.stringify(next));
  if (!exists) {
    void recordPostEngagement(post, 2);
  } else {
    void recordPostEngagement(post, -0.35);
  }
  return !exists;
};
