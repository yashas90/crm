import { useTheme } from "@/providers/theme-provider";
import { spacing } from "@/theme";
import { proCard, proCardPressed } from "@/theme/neubrutal";
import { type ReactNode, useMemo } from "react";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";

type CardProps = {
  children: ReactNode;
  onPress?: () => void;
  style?: ViewStyle;
};

export function Card({ children, onPress, style }: CardProps) {
  const { styles } = useScreenTheme();

  if (onPress) {
    return (
      <Pressable
        style={({ pressed }) => [styles.card, pressed && proCardPressed, style]}
        onPress={onPress}
      >
        {children}
      </Pressable>
    );
  }

  return <View style={[styles.card, style]}>{children}</View>;
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    card: {
      ...proCard,
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderRadius: 12,
      borderWidth: 1,
      padding: spacing.md,
    },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
