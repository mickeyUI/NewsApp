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
import { ArrowLeft, Bell, CheckCheck, Trash2 } from "lucide-react-native";
import { useFonts, Manrope_600SemiBold, Manrope_800ExtraBold } from "@expo-google-fonts/manrope";
import {
  AppNotification,
  clearNotifications,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../hooks/notificationsStorage";
import { getContext } from "../hooks/context";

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
  useFonts({ Manrope_600SemiBold, Manrope_800ExtraBold });

  const [items, setItems] = useState<AppNotification[]>([]);

  const loadList = useCallback(async () => {
    const list = await getNotifications();
    setItems(list);
    await refreshUnreadCount();
  }, [refreshUnreadCount]);

  useFocusEffect(
    useCallback(() => {
      void loadList();
    }, [loadList]),
  );

  const handlePressItem = async (item: AppNotification) => {
    if (!item.read) {
      await markNotificationRead(item.id);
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
    await markAllNotificationsRead();
    setItems((prev) => prev.map((entry) => ({ ...entry, read: true })));
    await refreshUnreadCount();
  };

  const handleClear = async () => {
    await clearNotifications();
    setItems([]);
    await refreshUnreadCount();
  };

  const hasUnread = items.some((item) => !item.read);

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
          <Text style={styles.title}>Notifications</Text>
          <Text style={styles.subtitle}>
            {items.length} {items.length === 1 ? "alert" : "alerts"}
          </Text>
        </View>

        <View style={styles.headerActions}>
          {hasUnread ? (
            <Pressable
              onPress={handleMarkAllRead}
              style={styles.iconBtn}
              hitSlop={8}
              accessibilityLabel="Mark all read"
            >
              <CheckCheck color="#250e5e" size={18} />
            </Pressable>
          ) : null}
          {items.length > 0 ? (
            <Pressable
              onPress={handleClear}
              style={styles.iconBtn}
              hitSlop={8}
              accessibilityLabel="Clear notifications"
            >
              <Trash2 color="#6b6875" size={18} />
            </Pressable>
          ) : (
            <View style={styles.placeholderBtn} />
          )}
        </View>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => handlePressItem(item)}
            style={({ pressed }) => [
              styles.card,
              !item.read && styles.cardUnread,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.cardTop}>
              <View style={styles.cardTitleRow}>
                {!item.read ? <View style={styles.unreadDot} /> : null}
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.title}
                </Text>
              </View>
              <Text style={styles.cardTime}>
                {formatRelative(item.receivedAt)}
              </Text>
            </View>
            {item.body ? (
              <Text style={styles.cardBody} numberOfLines={3}>
                {item.body}
              </Text>
            ) : null}
          </Pressable>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Bell color="#b9b6c2" size={34} />
            <Text style={styles.emptyTitle}>No notifications yet</Text>
            <Text style={styles.emptyText}>
              Breaking news alerts and updates will appear here.
            </Text>
          </View>
        }
      />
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
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e5e5ea",
    alignItems: "center",
    justifyContent: "center",
  },
  placeholderBtn: {
    width: 36,
    height: 36,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  titleWrap: {
    alignItems: "center",
  },
  title: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 17,
    color: "#111827",
  },
  subtitle: {
    fontSize: 11,
    color: "#8a8794",
  },
  listContent: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 24,
    flexGrow: 1,
    gap: 10,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e5e5ea",
    gap: 6,
  },
  cardUnread: {
    borderColor: "#fecdd3",
    backgroundColor: "#fffafb",
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardTitleRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#e11d48",
  },
  cardTitle: {
    flex: 1,
    fontFamily: "Manrope_600SemiBold",
    fontSize: 14,
    color: "#111827",
  },
  cardTime: {
    fontSize: 11,
    color: "#8a8794",
  },
  cardBody: {
    fontSize: 13,
    lineHeight: 18,
    color: "#4b5563",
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
  pressed: {
    opacity: 0.85,
  },
});
