import { isPrimaryTab, moreSection, resolveCallsRoute } from "@/navigation/primaryTabs";
import { useTheme } from "@/providers/theme-provider";
import { Ionicons } from "@expo/vector-icons";
import {
  BottomTabBarHeightCallbackContext,
  type BottomTabBarProps,
} from "@react-navigation/bottom-tabs";
import { CommonActions } from "@react-navigation/native";
import { useContext, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const ICON_SIZE = 24;
const PRIMARY_META: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  HomeTab: { label: "Home", icon: "home-outline" },
  LeadsTab: { label: "Inbox", icon: "people-outline" },
  CallingTab: { label: "Call", icon: "call-outline" },
  DialPadTab: { label: "Call", icon: "call-outline" },
  VisitsTab: { label: "Visits", icon: "location-outline" },
};

export function PrimaryTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const onHeightChange = useContext(BottomTabBarHeightCallbackContext);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);
  const routeNames = state.routes.map((route) => route.name);
  const callsRoute = resolveCallsRoute(routeNames);
  const focusedName = state.routes[state.index]?.name ?? "";
  const moreRoutes = state.routes.filter((route) => !isPrimaryTab(route.name, callsRoute));
  const moreFocused = !isPrimaryTab(focusedName, callsRoute);
  const slots = ["HomeTab", "LeadsTab", callsRoute, "VisitsTab"] as const;

  function openRoute(routeName: string) {
    const route = state.routes.find((item) => item.name === routeName);
    if (!route) return;
    const event = navigation.emit({
      type: "tabPress",
      target: route.key,
      canPreventDefault: true,
    });
    if (state.routes[state.index]?.key !== route.key && !event.defaultPrevented) {
      navigation.dispatch({
        ...CommonActions.navigate(route),
        target: state.key,
      });
    }
    setMoreOpen(false);
  }

  return (
    <View
      testID="main-tab-bar"
      onLayout={(event) => onHeightChange?.(event.nativeEvent.layout.height)}
      style={{
        flexDirection: "row",
        backgroundColor: colors.card,
        borderTopColor: colors.border,
        borderTopWidth: 1,
        paddingBottom: Math.max(insets.bottom, 8),
        paddingTop: 6,
      }}
    >
      {slots.map((name) => {
        const meta = PRIMARY_META[name];
        const route = state.routes.find((item) => item.name === name);
        const focused = focusedName === name;
        const badge = route ? descriptors[route.key]?.options.tabBarBadge : undefined;
        return (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={meta?.label ?? name}
            onPress={() => openRoute(name)}
            style={{ flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons
              name={focused ? (meta?.icon.replace("-outline", "") as never) : meta?.icon}
              size={ICON_SIZE}
              color={focused ? colors.primary : colors.textMuted}
            />
            <Text
              style={{
                marginTop: 2,
                fontSize: 11,
                fontWeight: "600",
                color: focused ? colors.primary : colors.textMuted,
              }}
            >
              {meta?.label ?? name}
            </Text>
            {badge != null && badge !== "" && badge !== 0 ? (
              <Text
                style={{
                  position: "absolute",
                  top: 2,
                  right: 16,
                  minWidth: 16,
                  overflow: "hidden",
                  borderRadius: 8,
                  backgroundColor: colors.danger,
                  color: "#ffffff",
                  fontSize: 10,
                  fontWeight: "700",
                  textAlign: "center",
                  paddingHorizontal: 4,
                }}
              >
                {String(badge)}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: moreFocused }}
        accessibilityLabel="More"
        testID="more-tab"
        onPress={() => setMoreOpen(true)}
        style={{ flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center" }}
      >
        <Ionicons
          name={moreFocused ? "grid" : "grid-outline"}
          size={ICON_SIZE}
          color={moreFocused ? colors.primary : colors.textMuted}
        />
        <Text
          style={{
            marginTop: 2,
            fontSize: 11,
            fontWeight: "600",
            color: moreFocused ? colors.primary : colors.textMuted,
          }}
        >
          More
        </Text>
      </Pressable>
      <Modal
        visible={moreOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setMoreOpen(false)}
      >
        <Pressable
          accessibilityLabel="Close more menu"
          onPress={() => setMoreOpen(false)}
          style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(28,36,48,0.45)" }}
        >
          <Pressable
            onPress={(event) => event.stopPropagation()}
            style={{
              maxHeight: "80%",
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              backgroundColor: colors.card,
              paddingTop: 12,
              paddingBottom: Math.max(insets.bottom, 16),
              paddingHorizontal: 16,
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: "700", color: colors.text, marginBottom: 8 }}>
              More
            </Text>
            {(["Work", "Performance", "Account"] as const).map((section) => {
              const routes = moreRoutes.filter((route) => moreSection(route.name) === section);
              if (routes.length === 0) return null;
              return (
                <View key={section}>
                  <Text
                    style={{
                      marginTop: 8,
                      marginBottom: 4,
                      fontSize: 12,
                      fontWeight: "700",
                      color: colors.textMuted,
                    }}
                  >
                    {section}
                  </Text>
                  {routes.map((route) => {
                    const options = descriptors[route.key]?.options;
                    const label =
                      typeof options?.tabBarLabel === "string"
                        ? options.tabBarLabel
                        : (options?.title ?? route.name);
                    const focused = route.name === focusedName;
                    return (
                      <Pressable
                        key={route.key}
                        accessibilityRole="button"
                        accessibilityState={{ selected: focused }}
                        onPress={() => openRoute(route.name)}
                        style={{
                          minHeight: 52,
                          justifyContent: "center",
                          borderRadius: 12,
                          paddingHorizontal: 12,
                          backgroundColor: focused ? colors.cardElevated : "transparent",
                        }}
                      >
                        <Text style={{ fontSize: 16, fontWeight: "600", color: colors.text }}>
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
