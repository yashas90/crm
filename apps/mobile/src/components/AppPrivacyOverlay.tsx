import { useTheme } from "@/providers/theme-provider";
import { colors, typography } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { AppState, type AppStateStatus, StyleSheet, Text, View } from "react-native";

/**
 * Covers the app when backgrounded so lead data is not visible in the OS app switcher.
 */
export function AppPrivacyOverlay() {
  const { colors, styles } = useScreenTheme();

  const [blurred, setBlurred] = useState(false);

  useEffect(() => {
    const handleChange = (nextState: AppStateStatus) => {
      setBlurred(nextState === "inactive" || nextState === "background");
    };

    const subscription = AppState.addEventListener("change", handleChange);
    return () => subscription.remove();
  }, []);

  if (!blurred) return null;

  return (
    <View style={styles.overlay} pointerEvents="auto" accessibilityLabel="PropNinja privacy screen">
      <Ionicons name="shield-checkmark" size={56} color={colors.primary} />
      <Text style={styles.title}>PropNinja</Text>
      <Text style={styles.subtitle}>Your session is protected</Text>
    </View>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    overlay: {
      ...StyleSheet.absoluteFillObject,
      zIndex: 9999,
      elevation: 9999,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.background,
      gap: 12,
    },
    title: {
      ...typography.heading,
      color: colors.text,
    },
    subtitle: {
      ...typography.body,
      color: colors.textMuted,
    },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
