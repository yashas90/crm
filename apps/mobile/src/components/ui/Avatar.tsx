import { CachedImage } from "@/components/ui/CachedImage";
import { useTheme } from "@/providers/theme-provider";
import { colors } from "@/theme";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

const PALETTE = ["#0d9488", "#204060", "#7c3aed", "#db2777", "#ea580c", "#0891b2"] as const;

function colorForName(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

type AvatarProps = {
  name: string;
  size?: number;
  imageUri?: string | null;
  authenticatedImage?: boolean;
};

export function Avatar({ name, size = 48, imageUri, authenticatedImage = false }: AvatarProps) {
  const { styles } = useScreenTheme();

  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2 ? `${parts[0][0] ?? ""}${parts[1][0] ?? ""}` : (parts[0]?.slice(0, 2) ?? "?");

  const radius = size / 2;

  if (imageUri) {
    return (
      <CachedImage
        uri={imageUri}
        authenticated={authenticatedImage}
        cachePolicy="memory-disk"
        style={{ width: size, height: size, borderRadius: radius }}
      />
    );
  }

  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: colorForName(name),
        },
      ]}
    >
      <Text style={[styles.text, { fontSize: size * 0.34 }]}>{initials.toUpperCase()}</Text>
    </View>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    avatar: {
      alignItems: "center",
      justifyContent: "center",
    },
    text: {
      color: "#fff",
      fontWeight: "700",
    },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
