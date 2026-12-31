import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { signOut } from "@react-native-firebase/auth";
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from "@react-native-firebase/firestore";
import * as Notifications from "expo-notifications";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import {
  Bell,
  BellOff,
  Bookmark,
  Check,
  ChevronRight,
  Globe,
  LogOut,
  Moon,
  Share2,
  SlidersHorizontal,
  Sun,
  User,
  X,
} from "lucide-react-native";
import { auth, db } from "../config/firebaseConfig";
import { refreshPreferredCategories } from "../hooks/fireStoreOperations";
import {
  clearLocalPersonalization,
  getPreferredLanguage,
  setPreferredLanguage,
} from "../hooks/userPersonalization";
import { getSavedPosts } from "../hooks/savedPosts";
import { setAnalyticsUserId } from "../hooks/analytics";
import { getContext } from "../hooks/context";
import { useTheme } from "../hooks/themeContext";

const APP_VERSION = "1.0.0";
const SHARE_URL = "https://newsapp-9d962.firebaseapp.com";
const MAX_TOPICS = 5;

const AVAILABLE_TOPICS = [
  "Politics",
  "Business",
  "Sports",
  "Health",
  "Entertainment",
  "International",
  "Neutral",
  "Technology",
  "Religion",
];

type ReadingLanguage = "am" | "en";
type PermissionState = "checking" | "granted" | "denied";

const getInitials = (displayName: string): string | null => {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const isAndroid13Plus =
  Platform.OS === "android" && Number(Platform.Version) >= 33;

const Profile = () => {
  const navigation = useNavigation<any>();
  const { unreadCount, refreshUnreadCount } = getContext();
  const { isDark, theme, setDarkMode } = useTheme();

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<ReadingLanguage>("am");
  const [savedCount, setSavedCount] = useState(0);
  const [topics, setTopics] = useState<string[]>([]);
  const [topicsLoaded, setTopicsLoaded] = useState(false);
  const [topicsModalVisible, setTopicsModalVisible] = useState(false);
  const [draftTopics, setDraftTopics] = useState<string[]>([]);
  const [savingTopics, setSavingTopics] = useState(false);
  const [notificationStatus, setNotificationStatus] =
    useState<PermissionState>("checking");
  const [signingOut, setSigningOut] = useState(false);

  const initials = useMemo(() => getInitials(name), [name]);

  const loadNotificationStatus = useCallback(async () => {
    try {
      if (isAndroid13Plus) {
        const granted = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
        setNotificationStatus(granted ? "granted" : "denied");
        return;
      }

      const permission = await Notifications.getPermissionsAsync();
      setNotificationStatus(permission.granted ? "granted" : "denied");
    } catch (error) {
      console.warn("Failed to check notification permission:", error);
      setNotificationStatus("denied");
    }
  }, []);

  const loadTopics = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) {
      setTopics([]);
      setTopicsLoaded(true);
      return;
    }

    try {
      const snapshot = await getDoc(doc(db, "users", user.uid));
      const data = snapshot.exists() ? snapshot.data() : null;
      const remotePrefs = Array.isArray(data?.preferences)
        ? data.preferences.filter(
            (item: unknown): item is string =>
              typeof item === "string" && AVAILABLE_TOPICS.includes(item),
          )
        : [];
      setTopics(remotePrefs);
    } catch (error) {
      console.warn("Failed to load followed topics:", error);
    } finally {
      setTopicsLoaded(true);
    }
  }, []);

  const refreshProfileStats = useCallback(async () => {
    const [savedPosts, storedLang] = await Promise.all([
      getSavedPosts(),
      getPreferredLanguage(),
      loadNotificationStatus(),
    ]);

    setSavedCount(savedPosts.length);
    if (storedLang === "am" || storedLang === "en") {
      setLanguage(storedLang);
    }
  }, [loadNotificationStatus]);

  useEffect(() => {
    const user = auth.currentUser;
    if (user) {
      setEmail(user.email ?? "");
      setName(user.displayName ?? "");
    }
    void loadTopics();
  }, [loadTopics]);

  useFocusEffect(
    useCallback(() => {
      void refreshProfileStats();
      void refreshUnreadCount();
    }, [refreshProfileStats, refreshUnreadCount]),
  );

  const handleLanguageChange = async (next: ReadingLanguage) => {
    if (next === language) return;
    setLanguage(next);
    await setPreferredLanguage(next);
  };

  const openTopicsModal = async () => {
    setDraftTopics(topics);
    setTopicsModalVisible(true);
    if (!topicsLoaded) {
      await loadTopics();
    }
  };

  useEffect(() => {
    if (topicsModalVisible && topicsLoaded && draftTopics.length === 0 && topics.length > 0) {
      setDraftTopics(topics);
    }
  }, [draftTopics.length, topics, topicsLoaded, topicsModalVisible]);

  const toggleDraftTopic = (topic: string) => {
    setDraftTopics((prev) => {
      if (prev.includes(topic)) {
        return prev.filter((item) => item !== topic);
      }
      if (prev.length >= MAX_TOPICS) {
        return prev;
      }
      return [...prev, topic];
    });
  };

  const handleSaveTopics = async () => {
    const user = auth.currentUser;
    if (!user) {
      Alert.alert("Session Expired", "Please sign in again to update topics.");
      return;
    }

    if (draftTopics.length === 0) {
      Alert.alert(
        "Select Topics",
        "Choose at least one topic to personalize your feed.",
      );
      return;
    }

    setSavingTopics(true);
    try {
      await setDoc(
        doc(db, "users", user.uid),
        {
          preferences: draftTopics,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      setTopics(draftTopics);
      await refreshPreferredCategories();
      setTopicsModalVisible(false);
    } catch (error) {
      console.error("Failed to save followed topics:", error);
      Alert.alert("Error", "Could not save your topics. Please try again.");
    } finally {
      setSavingTopics(false);
    }
  };

  const requestNotificationPermission = async () => {
    try {
      if (isAndroid13Plus) {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
          {
            title: "Notification Permission",
            message:
              "Allow ZenaOne to send you breaking news and important updates.",
            buttonNeutral: "Ask Me Later",
            buttonNegative: "Cancel",
            buttonPositive: "Allow",
          },
        );
        const granted = result === PermissionsAndroid.RESULTS.GRANTED;
        setNotificationStatus(granted ? "granted" : "denied");
        if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
          Alert.alert(
            "Notifications Disabled",
            "Enable notifications for ZenaOne in your device settings to receive breaking news alerts.",
            [
              { text: "Cancel", style: "cancel" },
              {
                text: "Open Settings",
                onPress: () => void Linking.openSettings(),
              },
            ],
          );
        }
        return;
      }

      const permission = await Notifications.requestPermissionsAsync();
      setNotificationStatus(permission.granted ? "granted" : "denied");
      if (!permission.granted && !permission.canAskAgain) {
        Alert.alert(
          "Notifications Disabled",
          "Enable notifications for ZenaOne in your device settings to receive breaking news alerts.",
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Open Settings",
              onPress: () => void Linking.openSettings(),
            },
          ],
        );
      }
    } catch (error) {
      console.warn("Failed to request notification permission:", error);
    }
  };

  const handleShareApp = async () => {
    try {
      await Share.share({
        message: `Stay updated with Ethiopian & world news on ZenaOne: ${SHARE_URL}`,
        url: SHARE_URL,
        title: "ZenaOne",
      });
    } catch (error) {
      console.warn("Failed to share app:", error);
    }
  };

  const performSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut(auth);
      await Promise.all([
        AsyncStorage.multiRemove([
          "viewIds",
          "readIds",
          "recentSearches",
          "appNotifications",
          "searchSuggestionCounts",
        ]),
        clearLocalPersonalization(),
        refreshPreferredCategories(),
        setAnalyticsUserId(null),
      ]);
      await refreshUnreadCount();
      navigation.reset({
        index: 0,
        routes: [{ name: "SplashScreen" }],
      });
    } catch (error) {
      console.error("Failed to sign out:", error);
      Alert.alert("Sign Out Failed", "Please try again.");
    } finally {
      setSigningOut(false);
    }
  };

  const confirmSignOut = () => {
    Alert.alert("Log Out", "Are you sure you want to log out of ZenaOne?", [
      { text: "Cancel", style: "cancel" },
      { text: "Log Out", style: "destructive", onPress: () => void performSignOut() },
    ]);
  };

  const notificationGranted = notificationStatus === "granted";

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.profileCard,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <View style={[styles.avatar, { backgroundColor: theme.avatarBg }]}>
            {initials ? (
              <Text style={styles.avatarText}>{initials}</Text>
            ) : (
              <User color="#FFFFFF" size={34} />
            )}
          </View>

          <View style={styles.profileInfo}>
            {name ? (
              <Text
                style={[styles.name, { color: theme.text }]}
                numberOfLines={1}
              >
                {name}
              </Text>
            ) : (
              <Text style={[styles.name, { color: theme.text }]}>
                ZenaOne Reader
              </Text>
            )}
            <Text
              style={[styles.email, { color: theme.textMuted }]}
              numberOfLines={1}
            >
              {email || "Signed in"}
            </Text>
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>
          PREFERENCES
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <View
            style={[
              styles.row,
              styles.rowBorder,
              { borderBottomColor: theme.divider },
            ]}
          >
            <View style={styles.rowLeft}>
              <View
                style={[styles.iconWrap, { backgroundColor: theme.accentSoft }]}
              >
                {isDark ? (
                  <Moon color={theme.accentText} size={18} />
                ) : (
                  <Sun color={theme.accentText} size={18} />
                )}
              </View>
              <Text style={[styles.rowLabel, { color: theme.text }]}>
                Dark Mode
              </Text>
            </View>
            <Switch
              value={isDark}
              onValueChange={setDarkMode}
              trackColor={{ false: "#CBD5E1", true: theme.accent }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View
            style={[
              styles.row,
              styles.rowBorder,
              { borderBottomColor: theme.divider },
            ]}
          >
            <View style={styles.rowLeft}>
              <View
                style={[styles.iconWrap, { backgroundColor: theme.accentSoft }]}
              >
                <Globe color={theme.accentText} size={18} />
              </View>
              <Text style={[styles.rowLabel, { color: theme.text }]}>
                Reading language
              </Text>
            </View>

            <View
              style={[
                styles.segmentWrap,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
            >
              {(
                [
                  { code: "am", label: "Amharic" },
                  { code: "en", label: "English" },
                ] as const
              ).map((option) => {
                const active = language === option.code;
                return (
                  <TouchableOpacity
                    key={option.code}
                    activeOpacity={0.8}
                    onPress={() => void handleLanguageChange(option.code)}
                    style={[
                      styles.segmentPill,
                      active && { backgroundColor: theme.accent },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        { color: active ? "#FFFFFF" : theme.textSecondary },
                      ]}
                    >
                      {option.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => void openTopicsModal()}
            style={styles.topicsRow}
          >
            <View style={styles.topicsHeader}>
              <View style={styles.rowLeft}>
                <View
                  style={[
                    styles.iconWrap,
                    { backgroundColor: theme.accentSoft },
                  ]}
                >
                  <SlidersHorizontal color={theme.accentText} size={18} />
                </View>
                <View>
                  <Text style={[styles.rowLabel, { color: theme.text }]}>
                    Followed topics
                  </Text>
                  <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                    {topicsLoaded
                      ? `${topics.length} of ${MAX_TOPICS} selected`
                      : "Loading topics..."}
                  </Text>
                </View>
              </View>
              <ChevronRight color={theme.textMuted} size={18} />
            </View>

            {topics.length > 0 ? (
              <View style={styles.chipsWrap}>
                {topics.map((topic) => (
                  <View
                    key={topic}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: theme.accentSoft,
                        borderColor: theme.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.chipText, { color: theme.accentText }]}
                    >
                      {topic}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              topicsLoaded && (
                <Text
                  style={[styles.emptyTopicsHint, { color: theme.textSubtle }]}
                >
                  Tap to choose up to {MAX_TOPICS} topics for your feed
                </Text>
              )
            )}
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>
          LIBRARY & ALERTS
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigation.navigate("SavedPosts")}
            style={[
              styles.row,
              styles.rowBorder,
              { borderBottomColor: theme.divider },
            ]}
          >
            <View style={styles.rowLeft}>
              <View
                style={[styles.iconWrap, { backgroundColor: theme.accentSoft }]}
              >
                <Bookmark color={theme.accentText} size={18} />
              </View>
              <Text style={[styles.rowLabel, { color: theme.text }]}>
                Saved articles
              </Text>
            </View>
            <View style={styles.rowRight}>
              <Text style={[styles.metaValue, { color: theme.textMuted }]}>
                {savedCount}
              </Text>
              <ChevronRight color={theme.textMuted} size={18} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigation.navigate("Notifications")}
            style={[
              styles.row,
              styles.rowBorder,
              { borderBottomColor: theme.divider },
            ]}
          >
            <View style={styles.rowLeft}>
              <View
                style={[styles.iconWrap, { backgroundColor: theme.accentSoft }]}
              >
                <Bell color={theme.accentText} size={18} />
              </View>
              <Text style={[styles.rowLabel, { color: theme.text }]}>
                Notifications
              </Text>
            </View>
            <View style={styles.rowRight}>
              {unreadCount > 0 && (
                <View
                  style={[styles.unreadBadge, { backgroundColor: theme.accent }]}
                >
                  <Text style={styles.unreadBadgeText}>
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </Text>
                </View>
              )}
              <ChevronRight color={theme.textMuted} size={18} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => void requestNotificationPermission()}
            style={styles.row}
          >
            <View style={styles.rowLeft}>
              <View
                style={[
                  styles.iconWrap,
                  {
                    backgroundColor: notificationGranted
                      ? theme.accentSoft
                      : theme.surfaceAlt,
                  },
                ]}
              >
                {notificationGranted ? (
                  <Bell color={theme.accentText} size={18} />
                ) : (
                  <BellOff color={theme.textMuted} size={18} />
                )}
              </View>
              <View>
                <Text style={[styles.rowLabel, { color: theme.text }]}>
                  Push notifications
                </Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  {notificationGranted
                    ? "Alerts enabled on this device"
                    : "Tap to enable breaking alerts"}
                </Text>
              </View>
            </View>
            <View style={styles.rowRight}>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: notificationGranted
                      ? "rgba(16, 185, 129, 0.14)"
                      : theme.surfaceAlt,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    {
                      color: notificationGranted
                        ? "#10B981"
                        : theme.textMuted,
                    },
                  ]}
                >
                  {notificationStatus === "checking"
                    ? "..."
                    : notificationGranted
                      ? "Allowed"
                      : "Off"}
                </Text>
              </View>
              <ChevronRight color={theme.textMuted} size={18} />
            </View>
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>
          ACCOUNT & APP
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => void handleShareApp()}
            style={[
              styles.row,
              styles.rowBorder,
              { borderBottomColor: theme.divider },
            ]}
          >
            <View style={styles.rowLeft}>
              <View
                style={[styles.iconWrap, { backgroundColor: theme.accentSoft }]}
              >
                <Share2 color={theme.accentText} size={18} />
              </View>
              <Text style={[styles.rowLabel, { color: theme.text }]}>
                Share ZenaOne
              </Text>
            </View>
            <ChevronRight color={theme.textMuted} size={18} />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            disabled={signingOut}
            onPress={confirmSignOut}
            style={styles.row}
          >
            <View style={styles.rowLeft}>
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: "rgba(239, 68, 68, 0.12)" },
                ]}
              >
                <LogOut color={theme.danger} size={18} />
              </View>
              <Text style={[styles.rowLabel, { color: theme.danger }]}>
                {signingOut ? "Logging out..." : "Logout"}
              </Text>
            </View>
            {signingOut ? (
              <ActivityIndicator size="small" color={theme.danger} />
            ) : (
              <ChevronRight color={theme.textMuted} size={18} />
            )}
          </TouchableOpacity>
        </View>

        <Text style={[styles.footerText, { color: theme.textSubtle }]}>
          ZenaOne v{APP_VERSION}
        </Text>
      </ScrollView>

      <Modal
        visible={topicsModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setTopicsModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setTopicsModalVisible(false)}
          />
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: theme.text }]}>
                  Followed topics
                </Text>
                <Text style={[styles.modalSubtitle, { color: theme.textMuted }]}>
                  Pick up to {MAX_TOPICS} topics ({draftTopics.length}/
                  {MAX_TOPICS})
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setTopicsModalVisible(false)}
                style={[
                  styles.closeBtn,
                  { backgroundColor: theme.surfaceAlt },
                ]}
              >
                <X color={theme.text} size={18} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalTopicsGrid}>
              {AVAILABLE_TOPICS.map((topic) => {
                const selected = draftTopics.includes(topic);
                const disabled = !selected && draftTopics.length >= MAX_TOPICS;
                return (
                  <TouchableOpacity
                    key={topic}
                    activeOpacity={0.75}
                    disabled={disabled}
                    onPress={() => toggleDraftTopic(topic)}
                    style={[
                      styles.topicOption,
                      {
                        backgroundColor: selected
                          ? theme.accent
                          : theme.surfaceAlt,
                        borderColor: selected ? theme.accent : theme.border,
                        opacity: disabled ? 0.45 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.topicOptionText,
                        { color: selected ? "#FFFFFF" : theme.text },
                      ]}
                    >
                      {topic}
                    </Text>
                    {selected && <Check color="#FFFFFF" size={14} />}
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => setTopicsModalVisible(false)}
                style={[
                  styles.modalBtn,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: theme.text }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={savingTopics || draftTopics.length === 0}
                onPress={() => void handleSaveTopics()}
                style={[
                  styles.modalBtn,
                  {
                    backgroundColor:
                      draftTopics.length === 0
                        ? theme.primaryBtnDisabled
                        : theme.accent,
                  },
                ]}
              >
                {savingTopics ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={[styles.modalBtnText, { color: "#FFFFFF" }]}>
                    Save
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

export default Profile;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 48,
    paddingBottom: 36,
  },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 24,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: {
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  profileInfo: {
    flex: 1,
    marginLeft: 16,
  },
  name: {
    fontSize: 20,
    fontWeight: "700",
  },
  email: {
    marginTop: 4,
    fontSize: 14,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.8,
    marginLeft: 6,
    marginBottom: 8,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
    marginBottom: 22,
  },
  row: {
    minHeight: 60,
    paddingHorizontal: 15,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
  },
  rowRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: "600",
  },
  rowSub: {
    fontSize: 12,
    marginTop: 2,
  },
  metaValue: {
    fontSize: 14,
    fontWeight: "600",
  },
  segmentWrap: {
    flexDirection: "row",
    borderRadius: 10,
    borderWidth: 1,
    padding: 2,
  },
  segmentPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: "600",
  },
  topicsRow: {
    paddingHorizontal: 15,
    paddingVertical: 14,
  },
  topicsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
    marginLeft: 48,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "600",
  },
  emptyTopicsHint: {
    marginTop: 10,
    marginLeft: 48,
    fontSize: 12,
  },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: "600",
  },
  footerText: {
    textAlign: "center",
    fontSize: 12,
    marginTop: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    padding: 20,
    paddingBottom: 32,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 18,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: "700",
  },
  modalSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  modalTopicsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 22,
  },
  topicOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
  topicOptionText: {
    fontSize: 14,
    fontWeight: "600",
  },
  modalActions: {
    flexDirection: "row",
    gap: 12,
  },
  modalBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  modalBtnText: {
    fontSize: 15,
    fontWeight: "700",
  },
});
