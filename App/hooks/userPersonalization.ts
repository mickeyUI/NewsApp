import AsyncStorage from "@react-native-async-storage/async-storage";

const AFFINITY_KEY = "userAffinity";
const LANGUAGE_KEY = "preferredLanguage";
const DECAY_FACTOR = 0.96;

export type AffinityMap = {
  categories: Record<string, number>;
  sources: Record<string, number>;
};

let cachedAffinity: AffinityMap | null = null;
let cachedLanguage: "am" | "en" | null | undefined = undefined;

const normalizeKey = (value: unknown) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

export const getAffinitySnapshot = async (): Promise<AffinityMap> => {
  if (cachedAffinity) return cachedAffinity;

  try {
    const raw = await AsyncStorage.getItem(AFFINITY_KEY);
    if (!raw) {
      cachedAffinity = { categories: {}, sources: {} };
      return cachedAffinity;
    }
    const parsed = JSON.parse(raw);
    cachedAffinity = {
      categories:
        parsed?.categories && typeof parsed.categories === "object"
          ? parsed.categories
          : {},
      sources:
        parsed?.sources && typeof parsed.sources === "object"
          ? parsed.sources
          : {},
    };
    return cachedAffinity;
  } catch (error) {
    console.warn("Couldn't read user affinity:", error);
    cachedAffinity = { categories: {}, sources: {} };
    return cachedAffinity;
  }
};

const decayMap = (map: Record<string, number>): Record<string, number> => {
  const next: Record<string, number> = {};
  for (const [key, val] of Object.entries(map)) {
    const decayed = Number(val) * DECAY_FACTOR;
    if (decayed >= 0.05) {
      next[key] = decayed;
    }
  }
  return next;
};

export const recordPostEngagement = async (
  post: any,
  weight: number,
): Promise<void> => {
  if (!post || weight <= 0) return;

  try {
    const current = await getAffinitySnapshot();
    const categories = decayMap(current.categories);
    const sources = decayMap(current.sources);

    const catKey = normalizeKey(post.category);
    if (catKey) {
      categories[catKey] = (categories[catKey] ?? 0) + weight;
    }

    const srcKey = normalizeKey(
      post.channelSource && post.channelSource !== "unknown"
        ? post.channelSource
        : post.channelUsername,
    );
    if (srcKey) {
      sources[srcKey] = (sources[srcKey] ?? 0) + weight;
    }

    cachedAffinity = { categories, sources };
    await AsyncStorage.setItem(AFFINITY_KEY, JSON.stringify(cachedAffinity));
  } catch (error) {
    console.warn("Couldn't record engagement:", error);
  }
};

export const getCachedPreferredLanguage = (): "am" | "en" | null =>
  cachedLanguage ?? null;

export const getPreferredLanguage = async (): Promise<"am" | "en" | null> => {
  if (cachedLanguage !== undefined) return cachedLanguage;

  try {
    const stored = await AsyncStorage.getItem(LANGUAGE_KEY);
    cachedLanguage = stored === "en" || stored === "am" ? stored : null;
    return cachedLanguage;
  } catch (error) {
    console.warn("Couldn't read preferred language:", error);
    cachedLanguage = null;
    return null;
  }
};

export const setPreferredLanguage = async (
  lang: "am" | "en",
): Promise<void> => {
  cachedLanguage = lang;
  try {
    await AsyncStorage.setItem(LANGUAGE_KEY, lang);
  } catch (error) {
    console.warn("Couldn't save preferred language:", error);
  }
};

export const clearLocalPersonalization = async (): Promise<void> => {
  cachedAffinity = { categories: {}, sources: {} };
  cachedLanguage = null;
  try {
    await AsyncStorage.multiRemove([AFFINITY_KEY, LANGUAGE_KEY]);
  } catch (error) {
    console.warn("Couldn't clear local personalization:", error);
  }
};
