import { useProjectsList } from "@/hooks/use-projects";
import { type SiteVisit, formatVisitTime, useCreateSiteVisit } from "@/hooks/use-site-visits";
import {
  addSiteVisitToDeviceCalendar,
  formatVisitManualDetails,
  siteVisitToMobileCalendarInput,
} from "@/lib/addVisitToCalendar";
import { openCustomerSiteVisitWhatsApp } from "@/lib/siteVisitWhatsApp";
import { useTheme } from "@/providers/theme-provider";
import { colors, radii, spacing, typography } from "@/theme";
import { getIstDateKey } from "@propninja/types/ist";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type ScheduleVisitSheetProps = {
  visible: boolean;
  leadId: string;
  leadName?: string;
  leadPhone?: string | null;
  onClose: () => void;
  onScheduled?: () => void;
};

export function ScheduleVisitSheet({
  visible,
  leadId,
  leadName,
  leadPhone,
  onClose,
  onScheduled,
}: ScheduleVisitSheetProps) {
  const { colors, styles } = useScreenTheme();

  const createVisit = useCreateSiteVisit();
  const [projectSearch, setProjectSearch] = useState("");
  const projects = useProjectsList(projectSearch);
  const [visitDate, setVisitDate] = useState(() => getIstDateKey());
  const [visitTime, setVisitTime] = useState("10:00");
  const [picker, setPicker] = useState<"date" | "time" | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [confirmedVisit, setConfirmedVisit] = useState<SiteVisit | null>(null);
  const [calendarToast, setCalendarToast] = useState(false);
  const [addingToCalendar, setAddingToCalendar] = useState(false);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);

  function resetForm() {
    setVisitDate(getIstDateKey());
    setVisitTime("10:00");
    setPicker(null);
    setProjectSearch("");
    setSelectedProjectId(null);
    setConfirmedVisit(null);
    setCalendarToast(false);
  }

  function handleClose() {
    resetForm();
    onClose();
  }

  function onPickerChange(event: DateTimePickerEvent, selected?: Date) {
    const mode = picker;
    setPicker(null);
    if (event.type === "dismissed" || !selected || !mode) return;
    if (mode === "date") {
      setVisitDate(istDateKey(selected));
      return;
    }
    const next = istVisitTime(selected);
    if (!next) {
      Alert.alert("Visit time", "Choose a 30-minute slot between 9:00 and 19:00 IST.");
      return;
    }
    setVisitTime(next);
  }

  async function handleConfirm() {
    if (!selectedProjectId) {
      Alert.alert("Project required", "Select the project for this visit.");
      return;
    }

    try {
      const created = await createVisit.mutateAsync({
        leadId,
        projectId: selectedProjectId,
        visitDate,
        visitTime,
      });
      onScheduled?.();
      setConfirmedVisit(created);
    } catch (err) {
      Alert.alert("Error", err instanceof Error ? err.message : "Could not schedule visit");
    }
  }

  async function handleWhatsAppCustomer() {
    if (!confirmedVisit) return;
    setSendingWhatsApp(true);
    try {
      const result = await openCustomerSiteVisitWhatsApp(confirmedVisit, "scheduled");
      if (!result.ok) {
        Alert.alert(
          "WhatsApp",
          result.error === "NO_PHONE"
            ? "Customer has no phone number on file."
            : "Could not open WhatsApp on this device.",
        );
      }
    } finally {
      setSendingWhatsApp(false);
    }
  }

  async function handleAddToCalendar() {
    if (!confirmedVisit) return;

    const calendarInput = siteVisitToMobileCalendarInput({
      ...confirmedVisit,
      lead: confirmedVisit.lead ?? {
        firstName: leadName?.split(" ")[0] ?? "Lead",
        lastName: leadName?.split(" ").slice(1).join(" ") ?? "",
        phone: leadPhone ?? null,
      },
    });

    setAddingToCalendar(true);
    try {
      const result = await addSiteVisitToDeviceCalendar(calendarInput);
      if (result === "added") {
        setCalendarToast(true);
        setTimeout(() => setCalendarToast(false), 2500);
        return;
      }

      Alert.alert(
        result === "denied" ? "Calendar access denied" : "Calendar unavailable",
        `Add this visit manually:\n\n${formatVisitManualDetails(calendarInput)}`,
      );
    } finally {
      setAddingToCalendar(false);
    }
  }

  const calendarInput = confirmedVisit
    ? siteVisitToMobileCalendarInput({
        ...confirmedVisit,
        lead: confirmedVisit.lead ?? {
          firstName: leadName?.split(" ")[0] ?? "Lead",
          lastName: leadName?.split(" ").slice(1).join(" ") ?? "",
          phone: leadPhone ?? null,
        },
      })
    : null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          {confirmedVisit && calendarInput ? (
            <>
              <Text style={styles.title}>Visit scheduled</Text>
              <Text style={styles.subtitle}>
                {calendarInput.leadName} · {confirmedVisit.visitDate} ·{" "}
                {formatVisitTime(confirmedVisit.visitTime)} · {confirmedVisit.duration} min
              </Text>
              <Text style={styles.confirmProperty}>
                {confirmedVisit.propertyLabel ??
                  confirmedVisit.propertyAddress ??
                  calendarInput.projectName ??
                  "Property TBD"}
              </Text>

              <Pressable
                style={[styles.secondaryBtn, sendingWhatsApp && styles.disabled]}
                onPress={() => void handleWhatsAppCustomer()}
                disabled={sendingWhatsApp}
              >
                <Text style={styles.secondaryBtnText}>
                  {sendingWhatsApp ? "Opening WhatsApp…" : "Message customer on WhatsApp"}
                </Text>
              </Pressable>

              <Pressable
                style={[styles.primaryBtn, addingToCalendar && styles.disabled]}
                onPress={() => void handleAddToCalendar()}
                disabled={addingToCalendar}
              >
                <Text style={styles.primaryBtnText}>
                  {addingToCalendar ? "Adding…" : "Add to phone calendar"}
                </Text>
              </Pressable>

              {calendarToast ? <Text style={styles.successToast}>Added to calendar ✓</Text> : null}

              <Pressable onPress={handleClose} style={styles.doneBtn}>
                <Text style={styles.doneBtnText}>Done</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.title}>Schedule Site Visit</Text>

              <Text style={styles.label}>Project</Text>
              <TextInput
                style={styles.input}
                value={projectSearch}
                onChangeText={setProjectSearch}
                placeholder="Search projects"
                placeholderTextColor={colors.textMuted}
              />
              {projects.isLoading ? (
                <Text style={styles.hint}>Loading projects…</Text>
              ) : projects.isError ? (
                <Text style={styles.hint}>Could not load projects. Try again later.</Text>
              ) : (projects.data ?? []).length === 0 ? (
                <Text style={styles.hint}>No matching projects.</Text>
              ) : (
                <View style={styles.projectList}>
                  {(projects.data ?? []).map((project) => {
                    const selected = selectedProjectId === project.id;
                    return (
                      <Pressable
                        key={project.id}
                        style={[styles.projectRow, selected && styles.projectRowSelected]}
                        onPress={() => setSelectedProjectId(project.id)}
                      >
                        <Text style={[styles.projectName, selected && styles.projectNameSelected]}>
                          {project.name}
                        </Text>
                        {selected ? <Text style={styles.checkmark}>✓</Text> : null}
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <Text style={styles.label}>Visit Date</Text>
              <Pressable style={styles.input} onPress={() => setPicker("date")}>
                <Text style={{ color: colors.text }}>{visitDate}</Text>
              </Pressable>

              <Text style={styles.label}>Visit Time</Text>
              <Pressable style={styles.input} onPress={() => setPicker("time")}>
                <Text style={{ color: colors.text }}>{visitTime} IST</Text>
              </Pressable>
              {picker ? (
                <DateTimePicker
                  value={pickerValue(picker, visitDate, visitTime)}
                  mode={picker}
                  minuteInterval={30}
                  onChange={onPickerChange}
                />
              ) : null}

              <Pressable
                style={[styles.primaryBtn, createVisit.isPending && styles.disabled]}
                onPress={() => void handleConfirm()}
                disabled={createVisit.isPending || !selectedProjectId}
              >
                <Text style={styles.primaryBtnText}>
                  {createVisit.isPending ? "Scheduling…" : "Schedule Site Visit"}
                </Text>
              </Pressable>
              <Pressable onPress={handleClose}>
                <Text style={styles.cancel}>Cancel</Text>
              </Pressable>
            </>
          )}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function istDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function istVisitTime(date: Date): string | null {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  const snapped = minute < 30 ? 0 : 30;
  if (hour < 9 || hour > 19 || (hour === 19 && snapped > 0)) return null;
  return `${String(hour).padStart(2, "0")}:${String(snapped).padStart(2, "0")}`;
}

function pickerValue(mode: "date" | "time", visitDate: string, visitTime: string): Date {
  const [year, month, day] = visitDate.split("-").map(Number);
  const [hour, minute] = visitTime.split(":").map(Number);
  if (mode === "date") return new Date(year ?? 2026, (month ?? 1) - 1, day ?? 1, 12, 0, 0);
  return new Date(year ?? 2026, (month ?? 1) - 1, day ?? 1, hour ?? 10, minute ?? 0, 0);
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
    sheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: radii.lg,
      borderTopRightRadius: radii.lg,
      padding: spacing.lg,
      gap: spacing.xs,
    },
    title: { ...typography.subheading, color: colors.text },
    subtitle: { color: colors.textMuted, marginBottom: spacing.sm },
    confirmProperty: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "600",
      marginBottom: spacing.sm,
    },
    label: { color: colors.textMuted, fontSize: 12, fontWeight: "600", marginTop: spacing.sm },
    input: {
      backgroundColor: colors.background,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      color: colors.text,
      padding: spacing.sm,
    },
    notes: { minHeight: 72, textAlignVertical: "top" },
    primaryBtn: {
      backgroundColor: colors.primary,
      borderRadius: radii.md,
      paddingVertical: 14,
      alignItems: "center",
      marginTop: spacing.md,
    },
    disabled: { opacity: 0.6 },
    primaryBtnText: { color: "#fff", fontWeight: "700" },
    secondaryBtn: {
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.primary,
      paddingVertical: 14,
      alignItems: "center",
      marginTop: spacing.sm,
    },
    secondaryBtnText: { color: colors.primary, fontWeight: "700" },
    successToast: {
      color: colors.primary,
      textAlign: "center",
      fontWeight: "600",
      marginTop: spacing.sm,
    },
    doneBtn: { alignItems: "center", paddingVertical: spacing.md },
    doneBtnText: { color: colors.textMuted, fontWeight: "600" },
    cancel: { color: colors.textMuted, textAlign: "center", paddingVertical: spacing.md },
    projectList: { gap: spacing.xs, marginBottom: spacing.sm },
    projectRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.sm,
    },
    projectRowSelected: {
      borderColor: colors.primary,
      backgroundColor: `${colors.primary}14`,
    },
    projectName: { color: colors.text, fontWeight: "500", flex: 1 },
    projectNameSelected: { color: colors.primary, fontWeight: "700" },
    checkmark: { color: colors.primary, fontWeight: "700", fontSize: 16 },
    hint: { color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
