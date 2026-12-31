import AsyncStorage from "@react-native-async-storage/async-storage";

const HOME_FEED_CACHE_KEY = "homeFeedCache_v1";
const MAX_CACHED_FEED_ITEMS = 50;
const MAX_CACHED_BREAKING_ITEMS = 5;

export type HomeFeedCache = {
  products: any[];
  queue: any[];
  breakingNews: any[];
  cachedAt: number;
};

const filterValidPosts = (value: unknown, maxItems: number): any[] => {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item) => item && typeof item.id === "string" && item.id.length > 0,
    )
    .slice(0, maxItems);
};

/**
 * Reads the last saved Home feed and Breaking News carousel snapshot from
 * AsyncStorage so the app can render immediately on launch.
 */
export const loadHomeFeedCache = async (): Promise<HomeFeedCache | null> => {
  try {
    const raw = await AsyncStorage.getItem(HOME_FEED_CACHE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;

    const products = filterValidPosts(parsed.products, MAX_CACHED_FEED_ITEMS);
    const remainingBudget = Math.max(0, MAX_CACHED_FEED_ITEMS - products.length);
    const queue = filterValidPosts(parsed.queue, remainingBudget);
    const breakingNews = filterValidPosts(
      parsed.breakingNews,
      MAX_CACHED_BREAKING_ITEMS,
    );

    if (products.length === 0 && breakingNews.length === 0) {
      return null;
    }

    const cachedAt =
      typeof parsed.cachedAt === "number" && Number.isFinite(parsed.cachedAt)
        ? parsed.cachedAt
        : 0;

    return {
      products,
      queue,
      breakingNews,
      cachedAt,
    };
  } catch (error) {
    console.warn("Couldn't read home feed cache:", error);
    return null;
  }
};

/**
 * Persists the current Home feed and Breaking News carousel snapshot to
 * AsyncStorage. Caps total stored items so startup reads stay fast.
 */
export const saveHomeFeedCache = async (snapshot: {
  products: any[];
  queue: any[];
  breakingNews: any[];
}): Promise<void> => {
  try {
    const products = filterValidPosts(snapshot.products, MAX_CACHED_FEED_ITEMS);
    const remainingBudget = Math.max(0, MAX_CACHED_FEED_ITEMS - products.length);
    const queue = filterValidPosts(snapshot.queue, remainingBudget);
    const breakingNews = filterValidPosts(
      snapshot.breakingNews,
      MAX_CACHED_BREAKING_ITEMS,
    );

    if (products.length === 0 && breakingNews.length === 0) {
      return;
    }

    const payload: HomeFeedCache = {
      products,
      queue,
      breakingNews,
      cachedAt: Date.now(),
    };

    await AsyncStorage.setItem(HOME_FEED_CACHE_KEY, JSON.stringify(payload));
  } catch (error) {
    console.warn("Couldn't save home feed cache:", error);
  }
};
