import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { doc, serverTimestamp, setDoc } from "@react-native-firebase/firestore";
import { useNavigation } from "@react-navigation/native";
import { Check, RotateCcw } from "lucide-react-native";
import {
  useFonts,
  Manrope_600SemiBold,
  Manrope_800ExtraBold,
} from "@expo-google-fonts/manrope";
import { auth, db } from "../config/firebaseConfig";
import { markOnboardedLocally } from "../hooks/authRouting";
import { refreshPreferredCategories } from "../hooks/fireStoreOperations";
import { getContext } from "../hooks/context";
import { FadeInView } from "../components/SkeletonLoader";

const MAX_PREFERENCES = 5;

const CATEGORIES = [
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

export default function OnboardingScreen() {
  const navigation = useNavigation<any>();
  const { pendingPostId, setPendingPostId } = getContext();
  useFonts({ Manrope_600SemiBold, Manrope_800ExtraBold });

  const [selectedPreferences, setSelectedPreferences] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const toggleCategory = (category: string) => {
    setSelectedPreferences((prev) => {
      if (prev.includes(category)) {
        return prev.filter((item) => item !== category);
      }
      if (prev.length >= MAX_PREFERENCES) {
        return prev;
      }
      return [...prev, category];
    });
  };

  const handleSavePreferences = async () => {
    const user = auth.currentUser;

    if (!user) {
      Alert.alert("Session Expired", "Please sign in again to continue.");
      navigation.reset({
        index: 0,
        routes: [{ name: "LoginScreen" }],
      });
      return;
    }

    if (selectedPreferences.length === 0) {
      Alert.alert(
        "Select Topics",
        "Please pick at least one topic to personalize your feed.",
      );
      return;
    }

    setLoading(true);
    try {
      await setDoc(
        doc(db, "users", user.uid),
        {
          uid: user.uid,
          email: user.email ?? null,
          preferences: selectedPreferences,
          isOnboarded: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      await markOnboardedLocally(user.uid);
      await refreshPreferredCategories();

      if (pendingPostId) {
        navigation.reset({
          index: 0,
          routes: [
            { name: "TabGroup" },
            { name: "PostView", params: { postId: pendingPostId } },
          ],
        });
        setPendingPostId(null);
      } else {
        navigation.reset({
          index: 0,
          routes: [{ name: "TabGroup" }],
        });
      }
    } catch (error) {
      console.error("Error saving preferences:", error);
      Alert.alert("Error", "Could not save preferences. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const canContinue = selectedPreferences.length > 0 && !loading;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <FadeInView duration={280} offsetY={12}>
          <View style={styles.header}>
            <Text style={styles.eyebrow}>PERSONALIZE FEED</Text>
            <Text style={styles.title}>Pick your topics</Text>
            <Text style={styles.subtitle}>
              Choose up to {MAX_PREFERENCES} categories you care about most.
            </Text>
          </View>

          <View style={styles.countRow}>
            <Text style={styles.countText}>
              {selectedPreferences.length} of {MAX_PREFERENCES} selected
            </Text>
            {selectedPreferences.length > 0 ? (
              <Pressable
                onPress={() => setSelectedPreferences([])}
                disabled={loading}
                hitSlop={8}
                style={styles.resetBtn}
              >
                <RotateCcw color="#6b6875" size={13} />
                <Text style={styles.resetText}>Reset</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.chipContainer}>
            {CATEGORIES.map((category) => {
              const isSelected = selectedPreferences.includes(category);
              const chipDisabled =
                loading ||
                (!isSelected && selectedPreferences.length >= MAX_PREFERENCES);
              return (
                <Pressable
                  key={category}
                  style={({ pressed }) => [
                    styles.chip,
                    isSelected && styles.chipSelected,
                    chipDisabled && !isSelected && styles.chipDisabled,
                    pressed && !chipDisabled && styles.pressed,
                  ]}
                  onPress={() => toggleCategory(category)}
                  disabled={chipDisabled}
                >
                  {isSelected ? (
                    <Check color="#ffffff" size={14} strokeWidth={2.5} />
                  ) : null}
                  <Text
                    style={[
                      styles.chipText,
                      isSelected && styles.chipTextSelected,
                    ]}
                  >
                    {category}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            style={({ pressed }) => [
              styles.button,
              !canContinue && styles.buttonDisabled,
              pressed && canContinue && styles.pressed,
            ]}
            onPress={handleSavePreferences}
            disabled={!canContinue}
          >
            {loading ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.buttonText}>Continue</Text>
            )}
          </Pressable>
        </FadeInView>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f5f8",
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  header: {
    marginBottom: 20,
  },
  eyebrow: {
    fontFamily: "Manrope_600SemiBold",
    fontSize: 12,
    letterSpacing: 1.6,
    color: "#250e5e",
    marginBottom: 8,
  },
  title: {
    fontFamily: "Manrope_800ExtraBold",
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.6,
    color: "#111827",
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: "#6b6875",
  },
  countRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  countText: {
    fontFamily: "Manrope_600SemiBold",
    fontSize: 13,
    color: "#6b6875",
  },
  resetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  resetText: {
    fontFamily: "Manrope_600SemiBold",
    fontSize: 13,
    color: "#6b6875",
  },
  chipContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 32,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#e5e5ea",
    backgroundColor: "#ffffff",
  },
  chipSelected: {
    backgroundColor: "#250e5e",
    borderColor: "#250e5e",
  },
  chipDisabled: {
    opacity: 0.45,
  },
  chipText: {
    fontFamily: "Manrope_600SemiBold",
    color: "#1f2937",
    fontSize: 14,
  },
  chipTextSelected: {
    color: "#ffffff",
  },
  button: {
    height: 52,
    backgroundColor: "#250e5e",
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.85,
  },
  buttonText: {
    fontFamily: "Manrope_600SemiBold",
    color: "#ffffff",
    fontSize: 15,
  },
});
