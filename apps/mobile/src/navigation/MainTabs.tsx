import { useDeferredStartupReady } from "@/hooks/use-deferred-startup";
import { useUnreadNotificationCount } from "@/hooks/use-notifications";
import { useIsAgent, useIsManager } from "@/hooks/use-role";
import { useTodaySiteVisits } from "@/hooks/use-site-visits";
import { useOpenTaskCount } from "@/hooks/use-tasks";
import { apiGet } from "@/lib/apiClient";
import { getCurrentUserId } from "@/lib/auth";
import { CALLING_QUEUE_QUERY } from "@/lib/callingQueueList";
import { peekDataCentreRecovery, rememberDataCentreScreen } from "@/lib/dataCentreRecovery";
import { LeadsStack } from "@/navigation/LeadsStack";
import { PrimaryTabBar } from "@/navigation/PrimaryTabBar";
import { ScreenSuspense, lazyNamed } from "@/navigation/lazyScreen";
import type { MainTabParamList } from "@/navigation/types";
import { HomeScreen } from "@/screens/HomeScreen";
import { colors, navigationTheme } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { isOverdueCheckIn } from "@propninja/types/site-visit-tracking";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";

const Tab = createBottomTabNavigator<MainTabParamList>();

// Leads is the default tab — eager import avoids blank native-stack + React.lazy.
const ProfileStack = lazyNamed(() => import("@/navigation/ProfileStack"), "ProfileStack");
const TeamStack = lazyNamed(() => import("@/navigation/TeamStack"), "TeamStack");
const VisitsStack = lazyNamed(() => import("@/navigation/VisitsStack"), "VisitsStack");
const PipelineScreen = lazyNamed(() => import("@/screens/PipelineScreen"), "PipelineScreen");
const TodayScreen = lazyNamed(() => import("@/screens/TodayScreen"), "TodayScreen");
const TasksScreen = lazyNamed(() => import("@/screens/TasksScreen"), "TasksScreen");
const DialPadScreen = lazyNamed(() => import("@/screens/DialPadScreen"), "DialPadScreen");
const CallingDataScreen = lazyNamed(
  () => import("@/screens/CallingDataScreen"),
  "CallingDataScreen",
);
const MyLeadsStack = lazyNamed(() => import("@/navigation/MyLeadsStack"), "MyLeadsStack");
const NotificationsScreen = lazyNamed(
  () => import("@/screens/NotificationsScreen"),
  "NotificationsScreen",
);
const LeaderboardScreen = lazyNamed(
  () => import("@/screens/LeaderboardScreen"),
  "LeaderboardScreen",
);

type IoniconName = ComponentProps<typeof Ionicons>["name"];

function tabIcon(name: IoniconName) {
  const activeName = (
    name.endsWith("-outline") ? name.slice(0, -"-outline".length) : name
  ) as IoniconName;
  return ({ focused, color, size }: { focused: boolean; color: string; size: number }) => (
    <Ionicons name={focused ? activeName : name} size={size} color={color} />
  );
}

type MainTabsProps = {
  onLogout: () => void;
};

/** Badge queries run only after first paint so Leads can render first. */
function useDeferredTabBadges() {
  const ready = useDeferredStartupReady();
  const unreadCount = useUnreadNotificationCount({ enabled: ready });
  const todayVisits = useTodaySiteVisits(undefined, { enabled: ready });
  const visitItems = Array.isArray(todayVisits.data?.items) ? todayVisits.data.items : [];
  const visitsBadgeCount = visitItems.filter((visit) => visit.status !== "cancelled").length;
  const overdue = visitItems.some((visit) =>
    isOverdueCheckIn(visit.status, visit.visitDate, visit.visitTime),
  );
  const visitsBadge =
    visitsBadgeCount > 0 ? (visitsBadgeCount > 9 ? "9+" : visitsBadgeCount) : undefined;
  const openTaskCount = useOpenTaskCount({ enabled: ready });
  const notificationBadge = unreadCount > 0 ? (unreadCount > 9 ? "9+" : unreadCount) : undefined;
  const tasksBadge =
    openTaskCount !== undefined ? (openTaskCount > 9 ? "9+" : openTaskCount) : undefined;
  return { visitsBadge, visitsOverdue: overdue, notificationBadge, tasksBadge };
}

export function MainTabs({ onLogout }: MainTabsProps) {
  const isManager = useIsManager();
  const isAgent = useIsAgent();
  const { visitsBadge, visitsOverdue, notificationBadge, tasksBadge } = useDeferredTabBadges();
  const callingBadgeQuery = useQuery({
    queryKey: ["calling-stats"],
    queryFn: () => apiGet<{ badge: number }>("/api/agent/calling-data/stats"),
    enabled: isAgent,
    // Dialer return must not refetch this shared cache. A new stats object
    // rebuilds the calling-list header and Android jumps the queue to the top.
    ...CALLING_QUEUE_QUERY,
  });
  const leadsBadgeQuery = useQuery({
    queryKey: ["my-leads-stats"],
    queryFn: () => apiGet<{ hot: number }>("/api/agent/leads/stats"),
    enabled: isAgent,
    retry: false,
    refetchInterval: false,
    meta: { suppressErrorToast: true },
  });
  const callingBadge = callingBadgeQuery.data?.badge || undefined;
  const hotBadge = leadsBadgeQuery.data?.hot || undefined;
  const restoreCalling =
    isAgent && peekDataCentreRecovery(getCurrentUserId())?.screen === "CallingTab";

  return (
    <ScreenSuspense>
      <Tab.Navigator
        initialRouteName={restoreCalling ? "CallingTab" : "HomeTab"}
        screenListeners={{
          state: (event) => {
            const state = event.data.state;
            const name = state?.routes[state.index]?.name;
            void rememberDataCentreScreen(getCurrentUserId(), name === "CallingTab");
          },
        }}
        // React Navigation calls `tabBar` inside SafeAreaInsetsContext.Consumer.
        // Passing the component function directly runs its hooks outside a component.
        tabBar={(props) => <PrimaryTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          lazy: true,
          tabBarHideOnKeyboard: true,
        }}
      >
        <Tab.Screen
          name="HomeTab"
          component={HomeScreen}
          options={{
            title: "Home",
            lazy: false,
            tabBarIcon: tabIcon("sunny-outline"),
          }}
        />
        <Tab.Screen
          name="LeadsTab"
          component={LeadsStack}
          options={{
            title: "Leads",
            tabBarIcon: tabIcon("people-outline"),
          }}
        />
        <Tab.Screen
          name="PipelineTab"
          component={PipelineScreen}
          options={{
            title: "Pipeline",
            tabBarIcon: tabIcon("git-network-outline"),
            headerShown: true,
            ...navigationTheme,
          }}
        />
        {isManager ? (
          <Tab.Screen
            name="TeamTab"
            component={TeamStack}
            options={{
              title: "Team",
              tabBarIcon: tabIcon("people-circle-outline"),
              headerShown: false,
            }}
          />
        ) : (
          <Tab.Screen
            name="TodayTab"
            component={TodayScreen}
            options={{
              title: "Today",
              tabBarIcon: tabIcon("today-outline"),
              headerShown: true,
              ...navigationTheme,
            }}
          />
        )}
        <Tab.Screen
          name="DialPadTab"
          component={DialPadScreen}
          options={{
            title: "Dial",
            tabBarIcon: tabIcon("call-outline"),
            headerShown: false,
          }}
        />
        {isAgent ? (
          <Tab.Screen
            name="CallingTab"
            component={CallingDataScreen}
            options={{
              title: "Calling",
              tabBarIcon: tabIcon("call-outline"),
              tabBarBadge: callingBadge,
              headerShown: false,
            }}
          />
        ) : null}
        {isAgent ? (
          <Tab.Screen
            name="MyLeadsTab"
            component={MyLeadsStack}
            options={{
              title: "My Leads",
              tabBarIcon: tabIcon("ribbon-outline"),
              tabBarBadge: hotBadge,
              headerShown: false,
            }}
          />
        ) : null}
        <Tab.Screen
          name="VisitsTab"
          component={VisitsStack}
          options={{
            title: "Visits",
            tabBarIcon: tabIcon("location-outline"),
            tabBarBadge: visitsBadge,
            tabBarBadgeStyle: {
              backgroundColor: visitsOverdue ? colors.hot : colors.primary,
              color: "#ffffff",
              fontSize: 10,
              minWidth: 18,
              lineHeight: 14,
            },
            headerShown: false,
          }}
        />
        <Tab.Screen
          name="TasksTab"
          component={TasksScreen}
          options={{
            title: "Tasks",
            tabBarIcon: tabIcon("checkbox-outline"),
            tabBarBadge: tasksBadge,
            tabBarBadgeStyle: {
              backgroundColor: colors.hot,
              color: "#ffffff",
              fontSize: 10,
              minWidth: 18,
              lineHeight: 14,
              borderWidth: 1,
              borderColor: colors.border,
            },
            headerShown: false,
          }}
        />
        <Tab.Screen
          name="NotificationsTab"
          component={NotificationsScreen}
          options={{
            title: "Alerts",
            tabBarIcon: tabIcon("notifications-outline"),
            tabBarBadge: notificationBadge,
            tabBarBadgeStyle: {
              backgroundColor: colors.danger,
              color: colors.text,
              fontSize: 10,
              minWidth: 18,
              lineHeight: 14,
            },
            headerShown: false,
          }}
        />
        <Tab.Screen
          name="LeaderboardTab"
          component={LeaderboardScreen}
          options={{
            title: "Ranks",
            tabBarIcon: tabIcon("trophy-outline"),
            headerShown: false,
          }}
        />
        <Tab.Screen
          name="ProfileTab"
          options={{
            title: "Profile",
            tabBarIcon: tabIcon("person-circle-outline"),
            headerShown: false,
          }}
        >
          {() => <ProfileStack onLogout={onLogout} />}
        </Tab.Screen>
      </Tab.Navigator>
    </ScreenSuspense>
  );
}
