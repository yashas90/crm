import { useTheme } from "@/providers/theme-provider";
import { colors } from "@/theme";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

type BadgeProps = {
  label: string;
  backgroundColor?: string;
  color?: string;
};

export function Badge({ label, backgroundColor, color }: BadgeProps) {
  const { styles } = useScreenTheme();

  return (
    <View style={[styles.badge, backgroundColor ? { backgroundColor } : null]}>
      <Text style={[styles.text, color ? { color } : null]}>{label}</Text>
    </View>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    badge: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 3,
      backgroundColor: colors.card,
    },
    text: {
      color: colors.text,
      fontSize: 11,
      fontWeight: "600",
      letterSpacing: 0.2,
    },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
