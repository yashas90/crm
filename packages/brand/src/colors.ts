/** PropNinja logo palette — sampled from official brand assets */
export const brand = {
  navy: "#204060",
  navyDark: "#1a3550",
  navyLight: "#406080",
  red: "#C02020",
  redDark: "#9a1818",
  cream: "#F7F6F3",
  sticky: "#FEF08A",
  white: "#FFFFFF",
  black: "#000000",
  charcoal: "#1C2430",
  ink: "#243140",
  green: "#1F7A4D",
  greenDark: "#16653E",
} as const;

export type BrandColor = (typeof brand)[keyof typeof brand];
