import { useTheme } from "@/providers/theme-provider";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export function ScreenScaffold({
  title,
  subtitle,
  action,
  children,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={["top"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {title ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 12,
              paddingHorizontal: 16,
              paddingTop: 8,
              paddingBottom: 12,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 24, fontWeight: "700", color: colors.text }}>{title}</Text>
              {subtitle ? (
                <Text style={{ marginTop: 4, fontSize: 14, color: colors.textMuted }}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {action}
          </View>
        ) : null}
        {children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
