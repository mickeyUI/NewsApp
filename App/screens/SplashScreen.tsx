import { View, Text, Image } from "react-native";
import { useEffect, useRef } from "react";
import { onAuthStateChanged } from "@react-native-firebase/auth";
import { useNavigation } from "@react-navigation/native";
import { auth } from "../config/firebaseConfig";
import { navigateAfterAuth } from "../hooks/authRouting";
import { getContext } from "../hooks/context";

export default function SplashScreen() {
  const { pendingPostId, setPendingPostId } = getContext();
  const pendingRef = useRef(pendingPostId);
  pendingRef.current = pendingPostId;

  const navigation = useNavigation<any>();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      try {
        if (user) {
          await navigateAfterAuth(
            navigation,
            user.uid,
            pendingRef.current,
            setPendingPostId,
          );
        } else {
          navigation.reset({
            index: 0,
            routes: [{ name: "SignupScreen" }],
          });
        }
      } catch (error) {
        console.error("error on splashscreen", error);
        navigation.reset({
          index: 0,
          routes: [{ name: "LoginScreen" }],
        });
      }
    });

    return unsubscribe;
  }, [navigation, setPendingPostId]);

  return (
    <View
      style={{
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        gap: 30,
        backgroundColor: "#14141d",
      }}
    >
      <View
        style={{
          backgroundColor: "black",
          height: 200,
          width: 200,
          justifyContent: "center",
          alignItems: "center",
          borderRadius: 100,
          shadowColor: "white",
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.6,
          shadowRadius: 6,
          elevation: 34,
        }}
      >
        <View
          style={{
            overflow: "hidden",
            borderRadius: 100,
            height: 200,
            width: 200,
          }}
        >
          <Image
            source={require("../assets/icon.png")}
            style={{ width: 200, height: 200 }}
          />
        </View>
      </View>

      <Text
        style={{
          color: "white",
          fontSize: 25,
          fontWeight: "300",
          width: 200,
          textAlign: "center",
        }}
      >
        Stay Informed with us
      </Text>
    </View>
  );
}
