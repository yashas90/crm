import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { lazyNamed } from "@/navigation/lazyScreen";
import type { LeadsStackParamList } from "@/navigation/types";
import { useTheme } from "@/providers/theme-provider";
import { LeadsScreen } from "@/screens/LeadsScreen";
import { navigationThemeFor } from "@/theme";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

const Stack = createNativeStackNavigator<LeadsStackParamList>();

// Eager LeadsScreen — native-stack + React.lazy often renders a blank first tab.
const LeadCreateScreen = lazyNamed(() => import("@/screens/LeadCreateScreen"), "LeadCreateScreen");
const LeadDetailScreen = lazyNamed(() => import("@/screens/LeadDetailScreen"), "LeadDetailScreen");

export function LeadsStack() {
  const { colors } = useTheme();
  return (
    <ErrorBoundary screenName="LeadsStack">
      <Stack.Navigator screenOptions={navigationThemeFor(colors)}>
        <Stack.Screen name="LeadsScreen" component={LeadsScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="LeadCreateScreen"
          component={LeadCreateScreen}
          options={{ title: "New lead" }}
        />
        <Stack.Screen
          name="LeadDetailScreen"
          component={LeadDetailScreen}
          getId={({ params }) => params.leadId}
          options={{ title: "Lead detail" }}
        />
      </Stack.Navigator>
    </ErrorBoundary>
  );
}
