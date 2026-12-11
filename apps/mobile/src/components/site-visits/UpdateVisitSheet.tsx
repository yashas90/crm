import {
  type SiteVisit,
  formatVisitTime,
  useUpdateSiteVisit,
  visitLeadName,
} from "@/hooks/use-site-visits";
import { buildVisitOutcomePatch } from "@/lib/visitOutcomePatch";
import { useTheme } from "@/providers/theme-provider";
import { colors, radii, spacing, typography } from "@/theme";
import { getIstDateKey } from "@propninja/types/ist";
import { visitTimeSlots } from "@propninja/types/site-visit-tracking";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type UpdateChoice = "done" | "reschedule" | "cancel";

type UpdateVisitSheetProps = {
  visible: boolean;
  visit: SiteVisit | null;
  onClose: () => void;
  onUpdated?: () => void;
  onCheckIn?: (visit: SiteVisit) => void;
};

export function UpdateVisitSheet({
  visible,
  visit,
  onClose,
  onUpdated,
  onCheckIn,
}: UpdateVisitSheetProps) {
  const { colors, styles } = useScreenTheme();
  const updateVisit = useUpdateSiteVisit();
  const [choice, setChoice] = useState<UpdateChoice | null>(null);
  const [reason, setReason] = useState("");
  const [visitDate, setVisitDate] = useState(() => getIstDateKey());
  const [visitTime, setVisitTime] = useState("10:00");
  const [showDatePicker, setShowDatePicker] = useState(false);

  useEffect(() => {
    if (!visible || !visit) return;
    setChoice(null);
    setReason("");
    setVisitDate(visit.visitDate || getIstDateKey());
    setVisitTime(visit.visitTime.slice(0, 5));
    setShowDatePicker(false);
  }, [visible, visit]);

  if (!visit) return null;

  const leadName = visitLeadName(visit);
  const projectName = visit.project?.name ?? visit.propertyLabel ?? "No project";

  function onDatePicked(event: DateTimePickerEvent, selected?: Date) {
    setShowDatePicker(false);
    if (event.type === "dismissed" || !selected) return;
    setVisitDate(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(selected),
    );
  }

  async function save() {
    if (!choice || !visit) return;
    const built = buildVisitOutcomePatch(
      choice === "done"
        ? { action: "done", projectId: visit.projectId }
        : choice === "cancel"
          ? { action: "cancel", reason }
          : { action: "reschedule", reason, visitDate, visitTime },
    );
    if (!built.ok) {
      Alert.alert("Update visit", built.message);
      return;
    }
    try {
      await updateVisit.mutateAsync({ id: visit.id, payload: built.payload });
      onUpdated?.();
      onClose();
    } catch (error) {
      Alert.alert(
        "Update visit",
        error instanceof Error ? error.message : "Could not update visit",
      );
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>Update site visit</Text>
            <Text style={styles.subtitle}>
              {leadName} · {projectName}
            </Text>
            <Text style={styles.subtitle}>
              {visit.visitDate} · {formatVisitTime(visit.visitTime)}
            </Text>

            <View style={styles.choices}>
              <Choice
                label="Site visit done"
                active={choice === "done"}
                onPress={() => setChoice("done")}
              />
              <Choice
                label="Rescheduled"
                active={choice === "reschedule"}
                onPress={() => setChoice("reschedule")}
              />
              <Choice
                label="Cancelled"
                active={choice === "cancel"}
                onPress={() => setChoice("cancel")}
              />
            </View>

            {choice === "reschedule" || choice === "cancel" ? (
              <>
                <Text style={styles.label}>Reason</Text>
                <TextInput
                  style={styles.input}
                  value={reason}
                  onChangeText={setReason}
                  placeholder="Why is this visit changing?"
                  placeholderTextColor={colors.textMuted}
                  multiline
                />
              </>
            ) : null}

            {choice === "reschedule" ? (
              <>
                <Text style={styles.label}>Rescheduled to</Text>
                <Pressable style={styles.dateButton} onPress={() => setShowDatePicker(true)}>
                  <Text style={styles.dateButtonText}>{visitDate}</Text>
                </Pressable>
                {showDatePicker ? (
                  <DateTimePicker
                    value={pickerDate(visitDate)}
                    mode="date"
                    onChange={onDatePicked}
                  />
                ) : null}
                <View style={styles.slots}>
                  {visitTimeSlots().map((slot) => {
                    const active = visitTime.slice(0, 5) === slot;
                    return (
                      <Pressable
                        key={slot}
                        style={[styles.slot, active && styles.slotActive]}
                        onPress={() => setVisitTime(slot)}
                      >
                        <Text style={[styles.slotText, active && styles.slotTextActive]}>
                          {slot}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}

            <Pressable
              style={[styles.primaryBtn, (!choice || updateVisit.isPending) && styles.disabled]}
              onPress={() => void save()}
              disabled={!choice || updateVisit.isPending}
            >
              <Text style={styles.primaryBtnText}>
                {updateVisit.isPending ? "Saving…" : "Save update"}
              </Text>
            </Pressable>
            {onCheckIn ? (
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => {
                  onCheckIn(visit);
                  onClose();
                }}
              >
                <Text style={styles.secondaryBtnText}>Check in at the site</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={styles.secondaryBtn}
              onPress={onClose}
              disabled={updateVisit.isPending}
            >
              <Text style={styles.secondaryBtnText}>Close</Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function Choice({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const { styles } = useScreenTheme();
  return (
    <Pressable style={[styles.choice, active && styles.choiceActive]} onPress={onPress}>
      <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{label}</Text>
    </Pressable>
  );
}

function pickerDate(visitDate: string): Date {
  const [year, month, day] = visitDate.split("-").map(Number);
  return new Date(year ?? 2026, (month ?? 1) - 1, day ?? 1, 12, 0, 0);
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
    sheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: radii.lg,
      borderTopRightRadius: radii.lg,
      padding: spacing.lg,
      maxHeight: "88%",
    },
    title: { ...typography.subheading, color: colors.text },
    subtitle: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
    choices: { gap: spacing.sm, marginTop: spacing.md },
    choice: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      padding: spacing.md,
      backgroundColor: colors.background,
    },
    choiceActive: { borderColor: colors.primary, backgroundColor: `${colors.primary}14` },
    choiceText: { color: colors.text, fontWeight: "700" },
    choiceTextActive: { color: colors.primary },
    label: {
      color: colors.text,
      fontWeight: "700",
      marginTop: spacing.md,
      marginBottom: spacing.xs,
    },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      padding: spacing.md,
      color: colors.text,
      minHeight: 72,
      textAlignVertical: "top",
    },
    dateButton: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      padding: spacing.md,
    },
    dateButtonText: { color: colors.text, fontWeight: "700" },
    slots: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: spacing.sm },
    slot: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.pill,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    slotActive: { borderColor: colors.primary, backgroundColor: colors.primary },
    slotText: { color: colors.text, fontSize: 12, fontWeight: "600" },
    slotTextActive: { color: "#fff" },
    primaryBtn: {
      marginTop: spacing.lg,
      backgroundColor: colors.primary,
      borderRadius: radii.md,
      padding: spacing.md,
      alignItems: "center",
    },
    primaryBtnText: { color: "#fff", fontWeight: "800" },
    secondaryBtn: { marginTop: spacing.sm, padding: spacing.md, alignItems: "center" },
    secondaryBtnText: { color: colors.textMuted, fontWeight: "700" },
    disabled: { opacity: 0.5 },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
