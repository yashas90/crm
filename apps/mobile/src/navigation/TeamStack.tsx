import { lazyNamed } from "@/navigation/lazyScreen";
import type { TeamStackParamList } from "@/navigation/types";
import { useTheme } from "@/providers/theme-provider";
import { navigationThemeFor } from "@/theme";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Platform } from "react-native";

const Stack = createNativeStackNavigator<TeamStackParamList>();

const ManagerHomeScreen = lazyNamed(
  () => import("@/screens/ManagerHomeScreen"),
  "ManagerHomeScreen",
);
const TeamCallLogsScreen = lazyNamed(
  () => import("@/screens/TeamCallLogsScreen"),
  "TeamCallLogsScreen",
);

const detailScreenOptions = {
  gestureEnabled: true,
  fullScreenGestureEnabled: Platform.OS === "ios",
};

export function TeamStack() {
  const { colors } = useTheme();
  return (
    <Stack.Navigator
      screenOptions={{
        ...navigationThemeFor(colors),
        gestureEnabled: true,
        fullScreenGestureEnabled: Platform.OS === "ios",
      }}
    >
      <Stack.Screen
        name="TeamHomeScreen"
        component={ManagerHomeScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="TeamCallLogsScreen"
        component={TeamCallLogsScreen}
        options={{ title: "Team call logs", ...detailScreenOptions }}
      />
    </Stack.Navigator>
  );
}
