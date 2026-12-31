import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import {
  ArrowLeft,
  Bell,
  CheckCheck,
  ChevronRight,
} from "lucide-react-native";
import {
  useFonts,
  Manrope_600SemiBold,
  Manrope_800ExtraBold,
} from "@expo-google-fonts/manrope";
import { loadBreakingNotifications } from "../hooks/fireStoreOperations";
import {
  AppNotification,
  getNotifications,
  getReadBreakingIds,
  markAllBreakingPostsRead,
  markAllNotificationsRead,
  markBreakingPostRead,
  markNotificationRead,
} from "../hooks/notificationsStorage";
import { getContext } from "../hooks/context";
import { useTheme } from "../hooks/themeContext";

type NotificationRow = AppNotification & {
  fromDatabase?: boolean;
};

const formatRelative = (dateString: string) => {
  const ts = new Date(dateString).getTime();
  if (Number.isNaN(ts)) return "";
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
};

export default function NotificationsScreen() {
  const navigation = useNavigation<any>();
  const { refreshUnreadCount } = getContext();
  const { theme } = useTheme();
  useFonts({ Manrope_600SemiBold, Manrope_800ExtraBold });

  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadList = useCallback(
    async (forceServer = false) => {
      try {
        const [dbBreaking, localAlerts, readBreakingIds] = await Promise.all([
          loadBreakingNotifications(15, { forceServer }).catch(() => []),
          getNotifications(),
          getReadBreakingIds(),
        ]);

        const byPostId = new Map<string, NotificationRow>();
        const standalone: NotificationRow[] = [];

        // Seed with locally received FCM alerts
        for (const alert of localAlerts) {
          if (alert.postId) {
            byPostId.set(alert.postId, alert);
          } else {
            standalone.push(alert);
          }
        }

        // Merge database breaking news links (preferring DB headline, source & thumbnail)
        for (const post of dbBreaking) {
          const existing = byPostId.get(post.id);
          const source =
            post.channelSource && post.channelSource !== "unknown"
              ? post.channelSource
              : post.channelUsername || "Breaking";
          const title =
            post.summarizedText ||
            post.originalText ||
            existing?.title ||
            "Breaking News";
          const receivedAt =
            post.postedAt ??
            post.scrapedAt ??
            existing?.receivedAt ??
            new Date().toISOString();
          const isRead =
            readBreakingIds.has(post.id) || Boolean(existing?.read);

          byPostId.set(post.id, {
            id: existing?.id ?? `breaking-${post.id}`,
            title,
            body: "",
            postId: post.id,
            source,
            headerImage: post.headerImage || existing?.headerImage,
            isBreaking: true,
            receivedAt,
            read: isRead,
            fromDatabase: true,
          });
        }

        const merged = [...byPostId.values(), ...standalone].sort((a, b) =>
          String(b.receivedAt).localeCompare(String(a.receivedAt)),
        );

        setItems(merged);
        await refreshUnreadCount();
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [refreshUnreadCount],
  );

  useFocusEffect(
    useCallback(() => {
      void loadList();
    }, [loadList]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    void loadList(true);
  };

  const handlePressItem = async (item: NotificationRow) => {
    if (!item.read) {
      if (item.postId) {
        await markBreakingPostRead(item.postId);
      }
      if (!item.id.startsWith("breaking-")) {
        await markNotificationRead(item.id);
      }
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === item.id ? { ...entry, read: true } : entry,
        ),
      );
      await refreshUnreadCount();
    }

    if (item.postId) {
      navigation.navigate("PostView", { postId: item.postId });
    }
  };

  const handleMarkAllRead = async () => {
    const postIds = items
      .map((item) => item.postId)
      .filter((id): id is string => Boolean(id));
    await Promise.all([
      markAllBreakingPostsRead(postIds),
      markAllNotificationsRead(),
    ]);
    setItems((prev) => prev.map((entry) => ({ ...entry, read: true })));
    await refreshUnreadCount();
  };

  const hasUnread = items.some((item) => !item.read);

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
      edges={["top"]}
    >
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.surface,
            borderBottomColor: theme.divider,
          },
        ]}
      >
        <Pressable
          onPress={() => navigation.goBack()}
          style={[styles.iconBtn, { backgroundColor: theme.background }]}
          hitSlop={8}
          accessibilityLabel="Go back"
        >
          <ArrowLeft color={theme.icon} size={20} strokeWidth={2.2} />
        </Pressable>

        <Text style={[styles.title, { color: theme.text }]}>Notifications</Text>

        {hasUnread ? (
          <Pressable
            onPress={handleMarkAllRead}
            style={[styles.iconBtn, { backgroundColor: theme.background }]}
            hitSlop={8}
            accessibilityLabel="Mark all read"
          >
            <CheckCheck color={theme.accent} size={18} />
          </Pressable>
        ) : (
          <View style={styles.placeholderBtn} />
        )}
      </View>

      {loading ? (
        <View style={styles.empty}>
          <ActivityIndicator size="small" color={theme.accent} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshing={refreshing}
          onRefresh={onRefresh}
          ItemSeparatorComponent={() => (
            <View
              style={[styles.separator, { backgroundColor: theme.divider }]}
            />
          )}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => handlePressItem(item)}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: theme.surface },
                pressed && { backgroundColor: theme.pressed },
              ]}
            >
              <View style={styles.dotSlot}>
                {!item.read ? (
                  <View
                    style={[
                      styles.unreadDot,
                      { backgroundColor: theme.breaking },
                    ]}
                  />
                ) : null}
              </View>

              <View style={styles.rowBody}>
                <View style={styles.metaRow}>
                  <Text
                    style={[styles.breakingTag, { color: theme.breaking }]}
                  >
                    BREAKING
                  </Text>
                  {item.source ? (
                    <Text
                      style={[styles.metaText, { color: theme.textSubtle }]}
                      numberOfLines={1}
                    >
                      · {item.source}
                    </Text>
                  ) : null}
                  <Text style={[styles.metaText, { color: theme.textSubtle }]}>
                    · {formatRelative(item.receivedAt)}
                  </Text>
                </View>

                <Text
                  style={[
                    styles.headline,
                    { color: item.read ? theme.textSecondary : theme.text },
                  ]}
                  numberOfLines={2}
                >
                  {item.title}
                </Text>
              </View>

              {item.headerImage ? (
                <Image
                  source={{ uri: item.headerImage }}
                  style={[styles.thumb, { backgroundColor: theme.thumbnailBg }]}
                  resizeMode="cover"
                />
              ) : (
                <ChevronRight color={theme.iconMuted} size={16} />
              )}
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Bell color={theme.placeholder} size={32} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                No notifications yet
              </Text>
              <Text style={[styles.emptyText, { color: theme.textSubtle }]}>
                Breaking news alerts will appear here as links to the full story.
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
    backgroundColor: "#ffffff",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f0eef5",
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#f6f5f8",
    alignItems: "center",
    justifyContent: "center",
  },
  placeholderBtn: {
    width: 36,
    height: 36,
  },
  title: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 17,
    color: "#111827",
  },
  listContent: {
    flexGrow: 1,
  },
  separator: {
    height: 1,
    backgroundColor: "#f0eef5",
    marginLeft: 32,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 10,
    backgroundColor: "#ffffff",
  },
  rowPressed: {
    backgroundColor: "#f9f8fc",
  },
  dotSlot: {
    width: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#e11d48",
  },
  rowBody: {
    flex: 1,
    gap: 4,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  breakingTag: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 10,
    letterSpacing: 0.7,
    color: "#e11d48",
  },
  metaText: {
    fontSize: 11,
    color: "#8a8794",
    flexShrink: 1,
  },
  headline: {
    fontFamily: "Manrope_600SemiBold",
    fontSize: 14,
    lineHeight: 20,
    color: "#111827",
  },
  headlineRead: {
    color: "#4b5563",
  },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: "#f3f2f7",
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 8,
  },
  emptyTitle: {
    fontFamily: "Manrope_600SemiBold",
    fontSize: 15,
    color: "#111827",
  },
  emptyText: {
    fontSize: 13,
    color: "#8a8794",
    textAlign: "center",
    lineHeight: 18,
  },
});
