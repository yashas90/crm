import {
  type SiteVisit,
  formatVisitTime,
  visitLeadName,
  visitLocation,
  visitStatusColor,
  visitStatusLabel,
} from "@/hooks/use-site-visits";
import { useTheme } from "@/providers/theme-provider";
import { colors, radii, spacing } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { memo, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

type SiteVisitCardProps = {
  visit: SiteVisit;
  onPress: () => void;
  showAgent?: boolean;
  accentColor?: string;
  showUpdate?: boolean;
};

export const SiteVisitCard = memo(function SiteVisitCard({
  visit,
  onPress,
  showAgent,
  accentColor,
  showUpdate,
}: SiteVisitCardProps) {
  const { colors, styles } = useScreenTheme();

  const statusColor = visitStatusColor(visit.status);
  const borderColor = accentColor ?? statusColor;

  return (
    <Pressable style={[styles.card, { borderLeftColor: borderColor }]} onPress={onPress}>
      <View style={styles.header}>
        <Text style={styles.time}>{formatVisitTime(visit.visitTime)}</Text>
        <View style={[styles.badge, { backgroundColor: `${statusColor}22` }]}>
          <Text style={[styles.badgeText, { color: statusColor }]}>
            {visitStatusLabel(visit.status)}
          </Text>
        </View>
      </View>
      <Text style={styles.leadName}>{visitLeadName(visit)}</Text>
      {visit.confirmedByClient === false &&
      (visit.status === "scheduled" || visit.status === "reminder_sent") ? (
        <Text style={styles.meta}>Confirmation pending</Text>
      ) : null}
      <Text style={styles.meta} numberOfLines={2}>
        {visitLocation(visit)}
        {showAgent && visit.agent?.name ? ` · ${visit.agent.name}` : ""}
      </Text>
      {visit.visitDate ? (
        <Text style={styles.dateRow}>
          <Ionicons name="calendar-outline" size={12} color={colors.textMuted} /> {visit.visitDate}
        </Text>
      ) : null}
      {visit.outcomeNote ? (
        <Text style={styles.note} numberOfLines={2}>
          {visit.outcomeNote}
        </Text>
      ) : null}
      {showUpdate ? <Text style={styles.update}>Update</Text> : null}
    </Pressable>
  );
});

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: radii.md,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.border,
      borderLeftWidth: 4,
      gap: 4,
    },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    time: { color: colors.text, fontWeight: "700", fontSize: 15 },
    badge: { borderRadius: radii.pill, paddingHorizontal: 8, paddingVertical: 3 },
    badgeText: { fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
    leadName: { color: colors.text, fontSize: 16, fontWeight: "700" },
    meta: { color: colors.textMuted, fontSize: 13 },
    dateRow: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
    note: { color: colors.text, fontSize: 12, marginTop: 4 },
    update: { color: colors.primary, fontSize: 13, fontWeight: "800", marginTop: 8 },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
