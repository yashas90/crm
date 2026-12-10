import { Button } from "@/components/ui/Button";
import { useTheme } from "@/providers/theme-provider";
import { colors, spacing, typography } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

type AccessDeniedProps = {
  message?: string;
  onGoBack?: () => void;
};

export function AccessDenied({
  message = "You do not have permission to view this screen.",
  onGoBack,
}: AccessDeniedProps) {
  const { colors, styles } = useScreenTheme();

  return (
    <View style={styles.wrap}>
      <Ionicons name="lock-closed-outline" size={48} color={colors.textMuted} />
      <Text style={styles.title}>Access denied</Text>
      <Text style={styles.message}>{message}</Text>
      {onGoBack ? (
        <Button label="Go back" variant="secondary" onPress={onGoBack} style={styles.button} />
      ) : null}
    </View>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    wrap: {
      flex: 1,
      backgroundColor: colors.background,
      alignItems: "center",
      justifyContent: "center",
      padding: spacing.lg,
    },
    title: { ...typography.subheading, color: colors.text, marginTop: spacing.md },
    message: {
      color: colors.textMuted,
      textAlign: "center",
      marginTop: spacing.sm,
      lineHeight: 22,
      fontSize: 14,
    },
    button: { marginTop: spacing.lg, alignSelf: "stretch" },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
