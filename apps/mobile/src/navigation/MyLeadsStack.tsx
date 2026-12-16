import { lazyNamed } from "@/navigation/lazyScreen";
import type { MyLeadsStackParamList } from "@/navigation/types";
import { useTheme } from "@/providers/theme-provider";
import { navigationThemeFor } from "@/theme";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

const Stack = createNativeStackNavigator<MyLeadsStackParamList>();
const MyLeadsScreen = lazyNamed(() => import("@/screens/MyLeadsScreen"), "MyLeadsScreen");
const MyLeadDetailScreen = lazyNamed(
  () => import("@/screens/MyLeadDetailScreen"),
  "MyLeadDetailScreen",
);

export function MyLeadsStack() {
  const { colors } = useTheme();
  return (
    <Stack.Navigator screenOptions={navigationThemeFor(colors)}>
      <Stack.Screen name="MyLeadsHome" component={MyLeadsScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="MyLeadDetail"
        component={MyLeadDetailScreen}
        options={{ title: "Lead" }}
      />
    </Stack.Navigator>
  );
}
