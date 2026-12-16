export const lightColors = {
  primary: "#204060",
  primaryLight: "#406080",
  primaryDark: "#1a3550",
  accent: "#1F7A4D",
  background: "#F7F6F3",
  backgroundDark: "#12181F",
  card: "#FFFFFF",
  cardDark: "#1C2430",
  cardElevated: "#F1EFEA",
  text: "#1C2430",
  textMuted: "#5C6B7A",
  textDark: "#F4F7FB",
  textMutedDark: "#A8B4C0",
  border: "#E4E0D8",
  borderDark: "#2C3642",
  sticky: "#FEF08A",
  hot: "#C02020",
  success: "#1F7A4D",
  warning: "#B45309",
  danger: "#C02020",
  onPrimary: "#FFFFFF",
};

export const darkColors: typeof lightColors = {
  primary: "#8FB0CC",
  primaryLight: "#B7D0E4",
  primaryDark: "#6E95B4",
  accent: "#3DDA8C",
  background: "#12181F",
  backgroundDark: "#0C1116",
  card: "#1C2430",
  cardDark: "#161D26",
  cardElevated: "#243140",
  text: "#F4F7FB",
  textMuted: "#A8B4C0",
  textDark: "#F4F7FB",
  textMutedDark: "#A8B4C0",
  border: "#2C3642",
  borderDark: "#3A4654",
  sticky: "#3D4A2A",
  hot: "#F0B4B4",
  success: "#3DDA8C",
  warning: "#F5C16C",
  danger: "#F0B4B4",
  onPrimary: "#12181F",
};

/** Light palette. Screens that need the active scheme should use useTheme(). */
export const colors = lightColors;

export const typography = {
  heading: {
    fontSize: 22,
    fontWeight: "700" as const,
    letterSpacing: -0.3,
  },
  h2: {
    fontSize: 20,
    fontWeight: "700" as const,
    letterSpacing: -0.2,
  },
  h3: {
    fontSize: 17,
    fontWeight: "600" as const,
    letterSpacing: -0.1,
  },
  subheading: {
    fontSize: 16,
    fontWeight: "600" as const,
    letterSpacing: 0,
  },
  body: { fontSize: 15, fontWeight: "400" as const },
  caption: { fontSize: 13, fontWeight: "500" as const },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
};

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
  pill: 999,
};

export const shadows = {
  card: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  cardSm: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  /** @deprecated use card */
  get neu() {
    return shadows.card;
  },
  /** @deprecated use cardSm */
  get neuSm() {
    return shadows.cardSm;
  },
};

export function navigationThemeFor(palette: typeof lightColors) {
  return {
    headerStyle: { backgroundColor: palette.card },
    headerTintColor: palette.text,
    headerTitleStyle: {
      fontWeight: "600" as const,
      color: palette.text,
    },
    headerShadowVisible: false,
    contentStyle: { backgroundColor: palette.background },
  };
}

export const navigationTheme = navigationThemeFor(lightColors);
