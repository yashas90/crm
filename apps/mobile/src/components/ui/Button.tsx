import { hapticLight } from "@/lib/haptics";
import { useTheme } from "@/providers/theme-provider";
import { radii, shadows } from "@/theme";
import { useMemo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, type ViewStyle } from "react-native";

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  testID?: string;
};

export function Button({
  label,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  style,
  testID,
}: ButtonProps) {
  const { colors, styles } = useScreenTheme();
  const labelColor =
    variant === "secondary" ? colors.text : variant === "ghost" ? colors.primary : "#ffffff";

  const isDisabled = disabled || loading;

  return (
    <Pressable
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
      onPress={() => {
        if (!isDisabled) hapticLight();
        onPress();
      }}
      disabled={isDisabled}
    >
      {loading ? (
        <ActivityIndicator color={labelColor} />
      ) : (
        <Text style={[styles.label, { color: labelColor }]}>{label}</Text>
      )}
    </Pressable>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    base: {
      borderRadius: radii.sm,
      paddingVertical: 14,
      paddingHorizontal: 18,
      alignItems: "center",
      justifyContent: "center",
      minHeight: 48,
      ...shadows.cardSm,
    },
    primary: { backgroundColor: colors.primary },
    secondary: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
    },
    danger: { backgroundColor: colors.danger },
    ghost: { backgroundColor: "transparent", shadowOpacity: 0, elevation: 0 },
    pressed: { opacity: 0.92 },
    disabled: { opacity: 0.5 },
    label: { fontSize: 15, fontWeight: "600" },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
