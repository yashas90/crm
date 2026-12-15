import { FollowUpQuickPicker } from "@/components/FollowUpQuickPicker";
import type { OrgUser } from "@/hooks/use-users";
import { MOBILE_LEAD_STATUS_OPTIONS, formatLeadStatusLabel } from "@/lib/lead-status-options";
import { useTheme } from "@/providers/theme-provider";
import { colors, radii, shadows, spacing } from "@/theme";
import type { LeadStatus } from "@propninja/types/enums";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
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

const TERMINAL_STATUSES: LeadStatus[] = ["lost", "not_interested"];

const CLOSE_REASON_OPTIONS = [
  { value: "budget_issue", label: "Budget Issue" },
  { value: "not_serious", label: "Not Serious" },
  { value: "competitor", label: "Went to Competitor" },
  { value: "location_mismatch", label: "Location Mismatch" },
  { value: "project_mismatch", label: "Project Mismatch" },
  { value: "no_response", label: "No Response" },
  { value: "already_purchased", label: "Already Purchased" },
  { value: "future_requirement", label: "Future Requirement" },
  { value: "other", label: "Other" },
];

export type UpdateLeadStatusPayload = {
  leadStatus: LeadStatus;
  statusLabel: string;
  notes?: string;
  assignedTo?: string;
  nextFollowupAt?: string | null;
  closeReason?: string;
  closeReasonNote?: string;
};

type UpdateLeadStatusSheetProps = {
  visible: boolean;
  onClose: () => void;
  onSave: (payload: UpdateLeadStatusPayload) => void;
  currentStatus?: string | null;
  currentAssigneeId?: string | null;
  assigneeOptions?: OrgUser[];
  defaultAssigneeId?: string | null;
  assigneeLabel?: string;
  isSaving?: boolean;
};

export function UpdateLeadStatusSheet({
  visible,
  onClose,
  onSave,
  currentStatus,
  currentAssigneeId,
  assigneeOptions = [],
  defaultAssigneeId,
  assigneeLabel = "Assign to",
  isSaving = false,
}: UpdateLeadStatusSheetProps) {
  const { colors, styles } = useScreenTheme();

  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [assigneeId, setAssigneeId] = useState<string | null>(
    currentAssigneeId ?? defaultAssigneeId ?? null,
  );
  const [assignOpen, setAssignOpen] = useState(false);
  const [nextFollowupAt, setNextFollowupAt] = useState<string | null>(null);
  const [closeReason, setCloseReason] = useState<string | null>(null);
  const [closeReasonNote, setCloseReasonNote] = useState("");

  const showAssignee = assigneeOptions.length > 0;

  useEffect(() => {
    if (selectedLabel) return;
    setAssigneeId(currentAssigneeId ?? defaultAssigneeId ?? null);
  }, [currentAssigneeId, defaultAssigneeId, selectedLabel]);

  const selectedOption = MOBILE_LEAD_STATUS_OPTIONS.find((o) => o.label === selectedLabel);
  const showFollowUpPicker = selectedOption
    ? selectedOption.value === "contacted" ||
      selectedOption.value === "qualified" ||
      selectedOption.value === "negotiation"
    : false;
  const isTerminal = selectedOption ? TERMINAL_STATUSES.includes(selectedOption.value) : false;
  const assigneeName =
    assigneeOptions.find((u) => u.id === assigneeId)?.name ??
    (assigneeId ? "Selected agent" : "You");

  function handleSave() {
    if (!selectedOption || isSaving) return;
    if (showFollowUpPicker && !nextFollowupAt) {
      Alert.alert("Callback time required", "Pick when to call this lead back.");
      return;
    }
    if (isTerminal && !closeReason) {
      Alert.alert("Close reason required", "Select a reason for closing this lead.");
      return;
    }
    onSave({
      leadStatus: selectedOption.value,
      statusLabel: selectedOption.label,
      notes: notes.trim() || undefined,
      assignedTo: assigneeId && /^[0-9a-f-]{36}$/i.test(assigneeId) ? assigneeId : undefined,
      nextFollowupAt: showFollowUpPicker ? nextFollowupAt : undefined,
      closeReason: isTerminal && closeReason ? closeReason : undefined,
      closeReasonNote: isTerminal && closeReasonNote.trim() ? closeReasonNote.trim() : undefined,
    });
  }

  // Avoid mounting the native Modal on Android when hidden — can crash after repeated dials.
  if (!visible) return null;

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <SafeAreaView edges={["bottom"]} style={styles.sheetSafe}>
          <View style={styles.sheet}>
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
              <Text style={styles.title} testID="update-lead-status-title">
                Update lead status
              </Text>
              <Text style={styles.subtitle}>
                You can update the status of your essential lead after the call.
              </Text>

              <View style={styles.previousBanner}>
                <Text style={styles.previousBannerText}>
                  {currentStatus
                    ? `Previous: ${formatLeadStatusLabel(currentStatus)}`
                    : "No previous status found"}
                </Text>
              </View>

              <Text style={styles.sectionLabel}>Select status</Text>
              <View style={styles.chipGrid}>
                {MOBILE_LEAD_STATUS_OPTIONS.map((option) => {
                  const active = selectedLabel === option.label;
                  return (
                    <Pressable
                      key={option.label}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => setSelectedLabel(option.label)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {showAssignee ? (
                <>
                  <Text style={styles.sectionLabel}>{assigneeLabel}</Text>
                  <Pressable
                    style={styles.assignSelect}
                    onPress={() => setAssignOpen((open) => !open)}
                  >
                    <Text style={styles.assignSelectText}>{assigneeName}</Text>
                    <Text style={styles.assignChevron}>{assignOpen ? "▲" : "▼"}</Text>
                  </Pressable>
                  {assignOpen ? (
                    <View style={styles.assignList}>
                      {assigneeOptions.map((user) => (
                        <Pressable
                          key={user.id}
                          style={[
                            styles.assignOption,
                            assigneeId === user.id && styles.assignOptionActive,
                          ]}
                          onPress={() => {
                            setAssigneeId(user.id);
                            setAssignOpen(false);
                          }}
                        >
                          <Text
                            style={[
                              styles.assignOptionText,
                              assigneeId === user.id && styles.assignOptionTextActive,
                            ]}
                          >
                            {user.name}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </>
              ) : null}

              {showFollowUpPicker ? (
                <>
                  <Text style={styles.sectionLabel}>Callback time</Text>
                  <FollowUpQuickPicker value={nextFollowupAt} onChange={setNextFollowupAt} />
                </>
              ) : null}

              {isTerminal ? (
                <>
                  <Text style={styles.sectionLabel}>
                    Close reason <Text style={{ color: "#ef4444" }}>*</Text>
                  </Text>
                  <View style={styles.chipGrid}>
                    {CLOSE_REASON_OPTIONS.map((opt) => {
                      const active = closeReason === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => setCloseReason(opt.value)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={styles.sectionLabel}>Close note (optional)</Text>
                  <TextInput
                    style={styles.notesInput}
                    placeholder="Additional detail…"
                    placeholderTextColor={colors.textMuted}
                    value={closeReasonNote}
                    onChangeText={setCloseReasonNote}
                  />
                </>
              ) : null}

              <Text style={styles.sectionLabel}>Notes</Text>
              <TextInput
                style={styles.notesInput}
                multiline
                numberOfLines={4}
                placeholder="Enter something here…"
                placeholderTextColor={colors.textMuted}
                value={notes}
                onChangeText={setNotes}
                textAlignVertical="top"
              />

              <View style={styles.actions}>
                <Pressable style={styles.cancelButton} onPress={onClose} disabled={isSaving}>
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.saveButton,
                    (!selectedOption || isSaving) && styles.saveButtonDisabled,
                  ]}
                  onPress={handleSave}
                  disabled={!selectedOption || isSaving}
                  testID="update-lead-status-save"
                >
                  {isSaving ? (
                    <>
                      <ActivityIndicator color="#fff" />
                      <Text style={styles.saveButtonText}>Saving…</Text>
                    </>
                  ) : (
                    <Text style={styles.saveButtonText}>Save & finish</Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    sheetSafe: { maxHeight: "92%" },
    sheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: radii.lg,
      borderTopRightRadius: radii.lg,
      maxHeight: "100%",
      ...shadows.neu,
    },
    content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl },
    title: {
      color: colors.text,
      fontSize: 22,
      fontWeight: "800",
      textTransform: "capitalize",
    },
    subtitle: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
      marginBottom: spacing.xs,
    },
    previousBanner: {
      backgroundColor: "#1e293b",
      borderRadius: radii.md,
      paddingVertical: 12,
      paddingHorizontal: spacing.md,
      marginVertical: spacing.xs,
    },
    previousBannerText: {
      color: "#94a3b8",
      fontSize: 14,
      textAlign: "center",
    },
    sectionLabel: {
      color: colors.text,
      fontSize: 13,
      fontWeight: "700",
      marginTop: spacing.sm,
      textTransform: "capitalize",
    },
    chipGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 4,
    },
    chip: {
      borderWidth: 1.5,
      borderColor: colors.border,
      borderRadius: radii.pill,
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: colors.background,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipText: {
      color: colors.text,
      fontSize: 13,
      fontWeight: "600",
    },
    chipTextActive: { color: "#fff" },
    assignSelect: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      backgroundColor: colors.background,
    },
    assignSelectText: { color: colors.text, fontSize: 15, fontWeight: "600" },
    assignChevron: { color: colors.textMuted, fontSize: 12 },
    assignList: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      overflow: "hidden",
      marginTop: 4,
    },
    assignOption: {
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    assignOptionActive: { backgroundColor: `${colors.primary}15` },
    assignOptionText: { color: colors.text, fontSize: 14 },
    assignOptionTextActive: { color: colors.primary, fontWeight: "700" },
    notesInput: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      minHeight: 96,
      color: colors.text,
      fontSize: 15,
      backgroundColor: colors.background,
    },
    actions: {
      flexDirection: "row",
      gap: spacing.sm,
      marginTop: spacing.lg,
    },
    cancelButton: {
      flex: 1,
      backgroundColor: "#1e293b",
      borderRadius: radii.pill,
      paddingVertical: 14,
      alignItems: "center",
    },
    cancelButtonText: { color: "#fff", fontWeight: "700", fontSize: 15 },
    saveButton: {
      flex: 1,
      flexDirection: "row",
      gap: 8,
      backgroundColor: colors.primary,
      borderRadius: radii.pill,
      paddingVertical: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    saveButtonDisabled: { opacity: 0.5 },
    saveButtonText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
