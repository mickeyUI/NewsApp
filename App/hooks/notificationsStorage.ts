import AsyncStorage from "@react-native-async-storage/async-storage";

const NOTIFICATIONS_KEY = "appNotifications";
const READ_BREAKING_KEY = "readBreakingNotificationIds";
const MAX_NOTIFICATIONS = 50;
const MAX_READ_IDS = 150;

export type AppNotification = {
  id: string;
  title: string;
  body: string;
  postId?: string;
  source?: string;
  headerImage?: string;
  isBreaking?: boolean;
  receivedAt: string;
  read: boolean;
};

export const getNotifications = async (): Promise<AppNotification[]> => {
  try {
    const raw = await AsyncStorage.getItem(NOTIFICATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) => item && typeof item.id === "string" && typeof item.title === "string",
    );
  } catch (error) {
    console.warn("Couldn't read notifications:", error);
    return [];
  }
};

export const getReadBreakingIds = async (): Promise<Set<string>> => {
  try {
    const raw = await AsyncStorage.getItem(READ_BREAKING_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id) => typeof id === "string"));
  } catch {
    return new Set();
  }
};

export const markBreakingPostRead = async (postId: string): Promise<void> => {
  if (!postId) return;
  try {
    const existing = Array.from(await getReadBreakingIds());
    if (existing.includes(postId)) return;
    const next = [...existing, postId].slice(-MAX_READ_IDS);
    await AsyncStorage.setItem(READ_BREAKING_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
};

export const markAllBreakingPostsRead = async (
  postIds: string[],
): Promise<void> => {
  if (postIds.length === 0) return;
  try {
    const existing = await getReadBreakingIds();
    for (const id of postIds) {
      if (id) existing.add(id);
    }
    const next = Array.from(existing).slice(-MAX_READ_IDS);
    await AsyncStorage.setItem(READ_BREAKING_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
};

export const getUnreadNotificationCount = async (): Promise<number> => {
  const list = await getNotifications();
  return list.filter((item) => !item.read).length;
};

export const addNotification = async (
  input: Omit<AppNotification, "id" | "receivedAt" | "read"> & {
    id?: string;
    receivedAt?: string;
    read?: boolean;
  },
): Promise<AppNotification> => {
  const existing = await getNotifications();
  const entry: AppNotification = {
    id: input.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: input.title || "Breaking News",
    body: input.body || "",
    postId: input.postId,
    source: input.source,
    headerImage: input.headerImage,
    isBreaking: input.isBreaking ?? true,
    receivedAt: input.receivedAt || new Date().toISOString(),
    read: input.read ?? false,
  };

  // Avoid duplicate entries for the same messageId or same postId within 1 minute
  const deduped = existing.filter((item) => {
    if (item.id === entry.id) return false;
    if (entry.postId && item.postId === entry.postId) {
      const diff = Math.abs(
        new Date(entry.receivedAt).getTime() - new Date(item.receivedAt).getTime(),
      );
      if (diff < 60_000) return false;
    }
    return true;
  });

  const next = [entry, ...deduped].slice(0, MAX_NOTIFICATIONS);
  await AsyncStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(next));
  return entry;
};

export const markNotificationRead = async (id: string): Promise<void> => {
  const list = await getNotifications();
  const next = list.map((item) =>
    item.id === id ? { ...item, read: true } : item,
  );
  await AsyncStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(next));
};

export const markAllNotificationsRead = async (): Promise<void> => {
  const list = await getNotifications();
  const next = list.map((item) => ({ ...item, read: true }));
  await AsyncStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(next));
};

export const clearNotifications = async (): Promise<void> => {
  await AsyncStorage.multiRemove([NOTIFICATIONS_KEY, READ_BREAKING_KEY]);
};
