import { ComplianceChip } from "@/components/ComplianceChip";
import { FollowUpQuickPicker } from "@/components/FollowUpQuickPicker";
import { LeadContactActions } from "@/components/LeadContactActions";
import { LeadEditModal } from "@/components/LeadEditModal";
import { TasksSection } from "@/components/TasksSection";
import {
  type UpdateLeadStatusPayload,
  UpdateLeadStatusSheet,
} from "@/components/UpdateLeadStatusSheet";
import { WhatsAppTemplateSheet } from "@/components/WhatsAppTemplateSheet";
import { LeadDocumentsSection } from "@/components/documents/LeadDocumentsSection";
import { ScheduleVisitSheet } from "@/components/site-visits/ScheduleVisitSheet";
import { VisitDetailSheet } from "@/components/site-visits/VisitDetailSheet";
import { ErrorState } from "@/components/ui/ErrorState";
import { submitPersonalSimEvidence, useCalls, useLogCall } from "@/hooks/use-calls";
import { useLeadBrowser } from "@/hooks/use-lead-browser";
import {
  type LeadActivity,
  type LeadDetail,
  useAddLeadNote,
  useLead,
  useUpdateLead,
  useUpdateLeadFollowUp,
} from "@/hooks/use-leads";
import { useLeadLinkedUnit, useMessageTemplates } from "@/hooks/use-message-templates";
import {
  type SiteVisit,
  formatVisitTime,
  useLeadSiteVisits,
  visitLocation,
  visitStatusColor,
  visitStatusLabel,
} from "@/hooks/use-site-visits";
// Tasks are rendered via <TasksSection /> which fetches them itself.
import { useAssignableUsers } from "@/hooks/use-users";
import { useAutoDialerCallLog } from "@/hooks/useAutoDialerCallLog";
import { useRefreshOnFocus } from "@/hooks/useRefreshOnFocus";
import {
  getCallConsent,
  getChannelConsent,
  useTcfForLead,
  useUpsertTcfConsent,
} from "@/hooks/useTcf";
import { apiGet } from "@/lib/apiClient";
import { getCurrentUserId, getUser } from "@/lib/auth";
import { formatDateTime, formatRelativeTime } from "@/lib/dates";
import { feedbackCallSaved } from "@/lib/feedback";
import { formatLeadSourceDisplay, isMetaLeadSource } from "@/lib/lead-sources";
import { getLeadStatusDisplay } from "@/lib/lead-status-display";
import { buildLeadStatusPatch, isNaLeadStatus } from "@/lib/lead-status-options";
import { scoreBadgeStyle } from "@/lib/leadScore";
import { preparePersonalSimDial } from "@/lib/personalSimDial";
import { dialPhoneNumber } from "@/lib/phoneActions";
import type { LeadsStackParamList } from "@/navigation/types";
import { useTheme } from "@/providers/theme-provider";
import { colors, radii, shadows, spacing, typography } from "@/theme";
import { neuCard } from "@/theme/neubrutal";
import { statusStyle } from "@/theme/status";
import { Ionicons } from "@expo/vector-icons";
import { OUTCOME_LABELS, type VisitOutcome } from "@propninja/types/site-visit-tracking";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = NativeStackScreenProps<LeadsStackParamList, "LeadDetailScreen">;

function activityBody(activity: LeadActivity): string {
  const meta = activity.metadata;
  if (meta && typeof meta.text === "string" && meta.text.trim()) return meta.text;
  if (meta && typeof meta.message === "string" && meta.message.trim()) return meta.message;
  return activity.type.replace(/_/g, " ");
}

export function LeadDetailScreen({ route, navigation }: Props) {
  const { colors, styles } = useScreenTheme();

  const { leadId } = route.params;
  const {
    hasNext,
    hasPrevious,
    goToNextLead,
    goToPreviousLead,
    exitAfterNaStatus,
    exitToLeadsList,
    leadIndex,
    leadIds,
    canSwipe,
  } = useLeadBrowser(route, navigation);
  const [isExitingLead, setIsExitingLead] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const followUpY = useRef(0);
  const { data: lead, isLoading, isError, refetch } = useLead(leadId, { enabled: !isExitingLead });
  const { data: tcfData } = useTcfForLead(leadId);
  const upsertTcf = useUpsertTcfConsent(leadId);
  const { data: callsData, refetch: refetchCalls } = useCalls(
    {
      lead_id: leadId,
      page: "1",
      pageSize: "20",
    },
    { suppressErrorToast: true },
  );
  const callConsent = getCallConsent(tcfData);
  const logCall = useLogCall();
  const updateLead = useUpdateLead();
  const updateFollowUp = useUpdateLeadFollowUp(leadId);
  const {
    data: visitsData,
    isPending: visitsPending,
    isError: visitsError,
    refetch: refetchVisits,
  } = useLeadSiteVisits(leadId);
  const addNote = useAddLeadNote(leadId);
  const [statusSheetOpen, setStatusSheetOpen] = useState(false);
  const [statusSheetAfterCall, setStatusSheetAfterCall] = useState(false);
  const [scheduleVisitVisible, setScheduleVisitVisible] = useState(false);
  const [selectedVisit, setSelectedVisit] = useState<SiteVisit | null>(null);
  const [followUpAt, setFollowUpAt] = useState<string | null>(null);
  const [followUpSheet, setFollowUpSheet] = useState(false);
  const [exceptionReason, setExceptionReason] = useState("");
  const [exceptionReload, setExceptionReload] = useState(0);
  const [exceptionHours, setExceptionHours] = useState("48");
  const [exceptionInfo, setExceptionInfo] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [editVisible, setEditVisible] = useState(false);
  const [whatsappSheetVisible, setWhatsappSheetVisible] = useState(false);
  const [tab, setTab] = useState<"calls" | "notes" | "tasks" | "visits" | "documents">(
    route.params.initialTab ?? "calls",
  );
  const [noteText, setNoteText] = useState("");
  const [noteSaved, setNoteSaved] = useState(false);
  const { data: linkedUnit } = useLeadLinkedUnit(leadId);
  const messageTemplates = useMessageTemplates({ enabled: whatsappSheetVisible });
  useEffect(() => {
    let active = true;
    setExceptionInfo("Loading exception...");
    apiGet<{
      currentException: { reason: string; expiresAt: string } | null;
      items: Array<{
        reason: string;
        effective: boolean;
        resolutionReason: string | null;
        resolutionActor: string | null;
      }>;
    }>(`/api/leads/${leadId}/follow-up-exceptions`)
      .then((body) => {
        if (!active) return;
        const current = body.currentException
          ? `Current exception until ${body.currentException.expiresAt}: ${body.currentException.reason}`
          : "No effective exception.";
        const history = body.items
          .slice(0, 5)
          .map(
            (item) =>
              `${item.effective ? "Active" : "Closed"} ${item.reason}${item.resolutionReason ? ` (${item.resolutionReason}/${item.resolutionActor ?? "unknown"})` : ""}`,
          )
          .join("\n");
        setExceptionInfo(history ? `${current}\n${history}` : current);
      })
      .catch(() => {
        if (active) setExceptionInfo("Exception history unavailable.");
      });
    return () => {
      active = false;
    };
  }, [leadId, lead?.leadStatus, lead?.nextFollowupAt, exceptionReload]);
  const sessionUser = getUser();
  const insets = useSafeAreaInsets();
  const canReassign =
    sessionUser?.role === "admin" ||
    sessionUser?.role === "manager" ||
    sessionUser?.role === "agent";
  const teamMembers = useAssignableUsers({ enabled: canReassign });

  useEffect(() => {
    setTab(route.params.initialTab ?? "calls");
    setFollowUpAt(null);
    setStatusSheetOpen(false);
    setStatusSheetAfterCall(false);
  }, [leadId, route.params.initialTab]);

  const dialerLog = useAutoDialerCallLog({
    logCall: (payload) => logCall.mutateAsync(payload),
    submitDeviceEvidence: (input) => submitPersonalSimEvidence(input),
    onLogged: async (_outcome, meta) => {
      const counted = meta.counted !== false;
      if (counted) {
        void feedbackCallSaved();
        void Promise.all([refetch(), refetchCalls()]);
      }
      if (meta.leadId) {
        setStatusSheetAfterCall(counted);
        setStatusSheetOpen(true);
      }
    },
    onLogError: (err) => {
      Alert.alert("Error", err instanceof Error ? err.message : "Failed to save call.");
    },
  });

  const statusSheetVisible = statusSheetOpen;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_evt, gesture) =>
          canSwipe &&
          Math.abs(gesture.dx) > 16 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          canSwipe &&
          Math.abs(gesture.dx) > 16 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_evt, gesture) => {
          if (gesture.dx < -56) {
            goToNextLead();
          } else if (gesture.dx > 56) {
            goToPreviousLead();
          }
        },
      }),
    [canSwipe, goToNextLead, goToPreviousLead],
  );

  async function handleStatusSave(payload: UpdateLeadStatusPayload) {
    if (!lead) return;

    const afterCall = statusSheetAfterCall;
    const noteText = payload.notes?.trim();
    const closingLead = isNaLeadStatus(payload.leadStatus);

    try {
      const patch = buildLeadStatusPatch(payload, lead, { canReassign });

      await updateLead.mutateAsync({ leadId: lead.id, payload: patch });
    } catch (err) {
      setIsExitingLead(false);
      Alert.alert(
        "Status not saved",
        err instanceof Error ? err.message : "Could not update lead. Try Save again.",
      );
      return;
    }

    if (noteText) {
      try {
        await addNote.mutateAsync(noteText);
      } catch (err) {
        setIsExitingLead(false);
        Alert.alert(
          "Status saved",
          err instanceof Error
            ? `The status was saved. The note was not: ${err.message}`
            : "The status was saved. The note was not. You can retry the note.",
        );
        return;
      }
    }

    try {
      setStatusSheetOpen(false);
      setStatusSheetAfterCall(false);
      dialerLog.clearAutoLoggedCall();

      if (closingLead) {
        setIsExitingLead(true);
        setSavedToast("Marked not interested · next lead");
        setTimeout(() => setSavedToast(null), 1200);
        exitAfterNaStatus(lead.id);
        return;
      }

      void Promise.all([refetch(), refetchCalls()]);
      setSavedToast(afterCall ? "Call logged · status updated" : "Lead status updated");
      setTimeout(() => setSavedToast(null), 2500);
    } catch (err) {
      setIsExitingLead(false);
      Alert.alert("Error", err instanceof Error ? err.message : "Could not update lead.");
    }
  }

  // Lead detail is a heavy screen; refetching TCF + tasks alongside lead/calls on every focus
  // can stack multiple network requests and cause UI hitching.
  // Keep focus-refresh lightweight; staleTime + background query options handle the rest.
  useRefreshOnFocus(
    () => {
      if (isExitingLead) return Promise.resolve();
      return Promise.all([refetch(), refetchCalls()]);
    },
    { minIntervalMs: 30_000 },
  );

  useEffect(() => {
    if (isExitingLead || isLoading || lead) return;
    if (isError && hasNext) {
      goToNextLead();
      return;
    }
    if (isError && !hasNext) {
      exitToLeadsList();
    }
  }, [isError, hasNext, isExitingLead, isLoading, lead, goToNextLead, exitToLeadsList]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title:
        leadIds.length > 1 && leadIndex >= 0
          ? `Lead ${leadIndex + 1} of ${leadIds.length}`
          : "Lead detail",
      headerRight: () => (
        <View style={styles.headerActions}>
          {hasPrevious ? (
            <Pressable onPress={() => goToPreviousLead()} hitSlop={8} style={styles.headerNavBtn}>
              <Ionicons name="chevron-back" size={22} color={colors.text} />
            </Pressable>
          ) : null}
          {hasNext ? (
            <Pressable onPress={() => goToNextLead()} hitSlop={8} style={styles.headerNavBtn}>
              <Ionicons name="chevron-forward" size={22} color={colors.text} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => setEditVisible(true)}
            hitSlop={8}
            style={styles.headerNavBtn}
            accessibilityLabel="Edit lead"
          >
            <Ionicons name="pencil" size={22} color={colors.text} />
          </Pressable>
        </View>
      ),
    });
  }, [
    navigation,
    hasNext,
    hasPrevious,
    goToNextLead,
    goToPreviousLead,
    leadIds.length,
    leadIndex,
    colors,
    styles,
  ]);

  function setCallConsent(consented: boolean) {
    upsertTcf.mutate(
      { consent_type: "call", consented },
      {
        onError: (err) => {
          Alert.alert("Error", err instanceof Error ? err.message : "Failed to update consent.");
        },
      },
    );
  }

  async function startDial(which: "primary" | "secondary" = "primary") {
    if (!lead) return;
    const displayPhone = which === "secondary" ? lead.secondaryPhone : lead.phone;
    const prepared = await preparePersonalSimDial({
      leadId: lead.id,
      phone: displayPhone,
      which,
    });
    if (!prepared) {
      Alert.alert(
        "Number unavailable",
        "Could not load this lead’s phone number. Check your connection and try again.",
      );
      return;
    }
    const opened = await dialPhoneNumber(prepared.phone);
    if (opened) {
      dialerLog.beginCall(
        {
          leadId: lead.id,
          leadName: `${lead.firstName} ${lead.lastName}`,
          phoneNumber: prepared.phone,
        },
        prepared.sessionId,
      );
    }
  }

  async function dialWithConsentCheck(which: "primary" | "secondary" = "primary") {
    if (callConsent === false) {
      Alert.alert("Do not call", "This lead is marked as Do Not Call. Continue anyway?", [
        { text: "Cancel", style: "cancel" },
        { text: "Continue", style: "destructive", onPress: () => void startDial(which) },
      ]);
      return;
    }

    await startDial(which);
  }

  if (isExitingLead || isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (isError || !lead) {
    return (
      <ErrorState
        title="Lead not found"
        message="This lead may have been removed, moved to the NA pool, or you do not have access."
        retryLabel={hasNext ? "Next lead" : "Back to leads"}
        onRetry={() => {
          if (hasNext) {
            goToNextLead();
            return;
          }
          exitToLeadsList();
        }}
      />
    );
  }

  const summary = lead.leadSummary;
  const scoreStyle = typeof lead.score === "number" ? scoreBadgeStyle(lead.score) : null;
  const statusDisplay = getLeadStatusDisplay(lead);
  const statusColors = statusStyle(statusDisplay.tone);

  return (
    <>
      <View style={styles.container} {...panResponder.panHandlers}>
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: spacing.xl + insets.bottom + 72 },
          ]}
        >
          <View style={styles.profileCard}>
            <View style={styles.profileCardInner}>
              <Text style={styles.leadCode}>{lead.leadCode}</Text>
              <View style={styles.titleRow}>
                <Text style={styles.title}>
                  {lead.firstName} {lead.lastName}
                </Text>
                <View style={[styles.statusChip, { backgroundColor: statusColors.bg }]}>
                  <Text style={[styles.statusChipText, { color: statusColors.text }]}>
                    {statusDisplay.primary}
                  </Text>
                </View>
                <Pressable style={styles.changeStatusBtn} onPress={() => setStatusSheetOpen(true)}>
                  <Text style={styles.changeStatusBtnText}>Change status</Text>
                </Pressable>
              </View>
              <View style={styles.projectEnquiry}>
                <Text style={styles.projectEnquiryLabel}>Project enquired</Text>
                <Text style={styles.projectEnquiryValue}>
                  {lead.projectName?.trim() || "No project"}
                </Text>
              </View>
              <ComplianceChip callConsent={callConsent} />
              {scoreStyle ? (
                <View style={[styles.scoreChip, { backgroundColor: scoreStyle.bg }]}>
                  <Text style={[styles.scoreChipText, { color: scoreStyle.text }]}>
                    Score · {lead.score}
                  </Text>
                </View>
              ) : null}

              {dialerLog.verificationMessage ? (
                <Text style={styles.infoLabel}>{dialerLog.verificationMessage}</Text>
              ) : null}
              <Pressable
                onPress={() => lead.phone && void dialWithConsentCheck("primary")}
                style={styles.infoRow}
              >
                <Text style={styles.infoLabel}>Phone</Text>
                <Text style={styles.infoValue}>{lead.phone ?? "—"}</Text>
              </Pressable>
              {lead.secondaryPhone ? (
                <Pressable
                  onPress={() => void dialWithConsentCheck("secondary")}
                  style={styles.infoRow}
                >
                  <Text style={styles.infoLabel}>Secondary phone</Text>
                  <Text style={styles.infoValue}>{lead.secondaryPhone}</Text>
                </Pressable>
              ) : null}
              {lead.email ? (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Email</Text>
                  <Text style={styles.infoValue}>{lead.email}</Text>
                </View>
              ) : null}
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Assigned to</Text>
                <View style={styles.assignedRow}>
                  <Text style={styles.infoValue}>{lead.assignedUser?.name ?? "Unassigned"}</Text>
                  {lead.assignedUser?.id !== getCurrentUserId() ? (
                    <Pressable
                      style={styles.claimButton}
                      onPress={() =>
                        updateLead.mutate(
                          { leadId: lead.id, payload: { assignedTo: getCurrentUserId() } },
                          {
                            onError: (err) =>
                              Alert.alert(
                                "Error",
                                err instanceof Error ? err.message : "Failed to assign lead.",
                              ),
                          },
                        )
                      }
                      disabled={updateLead.isPending}
                    >
                      <Text style={styles.claimButtonText}>Assign to me</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
              {(lead.tags ?? []).length > 0 ? (
                <View style={styles.badgesRow}>
                  {lead.tags!.map((tag) => (
                    <Badge key={tag} label={tag} />
                  ))}
                </View>
              ) : null}

              <View style={styles.badgesRow}>
                {lead.city ? <Badge label={lead.city} /> : null}
                {lead.state ? <Badge label={lead.state} /> : null}
                {lead.leadSource ? (
                  <Badge label={formatLeadSourceDisplay(lead.leadSource)} />
                ) : null}
              </View>
            </View>
          </View>

          <LeadContactActions
            phone={lead.phone}
            leadId={lead.id}
            leadName={`${lead.firstName} ${lead.lastName}`}
            onCallPress={async () => {
              if (!lead.phone) {
                Alert.alert("No phone number", "This lead does not have a phone number.");
                return;
              }
              await dialWithConsentCheck("primary");
            }}
            onWhatsAppPress={() => setWhatsappSheetVisible(true)}
          />
          <Text style={styles.callHint}>
            Call opens your SIM dialer. When you return, the call is logged automatically — you can
            optionally update status and schedule a callback.
          </Text>

          <TcfConsentSection
            callConsent={callConsent}
            smsConsent={getChannelConsent(tcfData, "sms")}
            emailConsent={getChannelConsent(tcfData, "email")}
            isSaving={upsertTcf.isPending}
            onSetCallConsent={setCallConsent}
          />

          <View style={styles.summaryRow}>
            <SummaryCard label="Total calls" value={String(summary?.totalCalls ?? 0)} />
            <SummaryCard label="Last contacted" value={formatRelativeTime(lead.lastContactedAt)} />
            <SummaryCard
              label="Next follow-up"
              value={lead.nextFollowupAt ? formatDateTime(lead.nextFollowupAt) : "—"}
            />
          </View>

          {linkedUnit ? (
            <Pressable
              style={styles.linkedUnitCard}
              onPress={() =>
                navigation.getParent()?.navigate("ProfileTab", {
                  screen: "ProjectUnitScreen",
                  params: {
                    projectId: linkedUnit.projectId,
                    unitId: linkedUnit.id,
                    unitNumber: linkedUnit.unitNumber,
                  },
                })
              }
            >
              <View style={styles.linkedUnitHeader}>
                <Text style={styles.linkedUnitTitle}>Linked unit</Text>
                <Text style={styles.linkedUnitStatus}>{linkedUnit.status}</Text>
              </View>
              <Text style={styles.linkedUnitProject}>{linkedUnit.projectName}</Text>
              <Text style={styles.linkedUnitMeta}>
                Unit {linkedUnit.unitNumber} · F{linkedUnit.floor} · {linkedUnit.bedrooms} BHK
              </Text>
              {linkedUnit.bookingDocument?.bookingRef ? (
                <Text style={styles.linkedUnitRef}>{linkedUnit.bookingDocument.bookingRef}</Text>
              ) : null}
            </Pressable>
          ) : null}

          <View
            style={styles.followUpCard}
            onLayout={(event) => {
              followUpY.current = event.nativeEvent.layout.y;
            }}
          >
            <Text style={styles.followUpTitle}>Schedule follow-up</Text>
            <Text style={styles.followUpHint}>
              Qualified and negotiation leads need a future follow-up, an upcoming visit, or an
              exception reason. Duration defaults to 48 hours.
            </Text>
            {exceptionInfo ? <Text style={styles.followUpHint}>{exceptionInfo}</Text> : null}
            <TextInput
              value={exceptionReason}
              onChangeText={setExceptionReason}
              placeholder="Exception reason"
              style={styles.followUpHint}
            />
            <TextInput
              value={exceptionHours}
              onChangeText={setExceptionHours}
              keyboardType="number-pad"
              placeholder="Hours (1-168, default 48)"
              style={styles.followUpHint}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save exception"
              onPress={() => {
                const reason = exceptionReason.trim();
                if (!reason) {
                  Alert.alert("Exception reason required", "Enter a reason before saving.");
                  return;
                }
                updateFollowUp.mutate(
                  {
                    nextFollowupAt: new Date(Date.now() - 60_000).toISOString(),
                    exceptionReason: reason,
                    ...(Number.isFinite(Number(exceptionHours))
                      ? { exceptionDurationHours: Number(exceptionHours) }
                      : {}),
                  },
                  {
                    onSuccess: () => setExceptionReload((value) => value + 1),
                    onError: (err) =>
                      Alert.alert(
                        "Error",
                        err instanceof Error ? err.message : "Failed to save the exception.",
                      ),
                  },
                );
              }}
            >
              <Text style={styles.followUpTitle}>Save exception</Text>
            </Pressable>
            <FollowUpQuickPicker
              value={followUpAt ?? lead.nextFollowupAt}
              onChange={(iso) => {
                setFollowUpAt(iso);
                if (!iso) {
                  updateLead.mutate(
                    { leadId, payload: { nextFollowupAt: null } },
                    {
                      onError: (err) =>
                        Alert.alert(
                          "Error",
                          err instanceof Error ? err.message : "Failed to clear follow-up.",
                        ),
                    },
                  );
                  return;
                }
                updateFollowUp.mutate(
                  {
                    nextFollowupAt: iso,
                  },
                  {
                    onError: (err) =>
                      Alert.alert(
                        "Error",
                        err instanceof Error ? err.message : "Failed to update follow-up.",
                      ),
                  },
                );
              }}
            />
          </View>

          <View style={styles.noteBlock}>
            <Text style={styles.noteBlockTitle}>Activity</Text>
            {(lead.activities ?? []).length === 0 ? (
              <Text style={styles.empty}>No activity yet.</Text>
            ) : (
              lead.activities!.map((activity) => (
                <View key={`timeline-${activity.id}`} style={styles.activityRow}>
                  <Text style={styles.activityMeta}>
                    {activity.userName ?? "Agent"} · {formatRelativeTime(activity.createdAt)}
                  </Text>
                  <Text style={styles.activityText}>{activityBody(activity)}</Text>
                </View>
              ))
            )}
          </View>

          <LeadSourceBadge leadSource={lead.leadSource} adAttribution={lead.adAttribution} />

          <View style={styles.tabs}>
            <Pressable
              style={[styles.tab, tab === "calls" && styles.tabActive]}
              onPress={() => setTab("calls")}
            >
              <Text style={[styles.tabText, tab === "calls" && styles.tabTextActive]}>Calls</Text>
            </Pressable>
            <Pressable
              style={[styles.tab, tab === "tasks" && styles.tabActive]}
              onPress={() => setTab("tasks")}
            >
              <Text style={[styles.tabText, tab === "tasks" && styles.tabTextActive]}>Tasks</Text>
            </Pressable>
            <Pressable
              style={[styles.tab, tab === "notes" && styles.tabActive]}
              onPress={() => setTab("notes")}
            >
              <Text style={[styles.tabText, tab === "notes" && styles.tabTextActive]}>Notes</Text>
            </Pressable>
            <Pressable
              style={[styles.tab, tab === "visits" && styles.tabActive]}
              onPress={() => setTab("visits")}
            >
              <Text style={[styles.tabText, tab === "visits" && styles.tabTextActive]}>
                Site Visits
              </Text>
            </Pressable>
            <Pressable
              style={[styles.tab, tab === "documents" && styles.tabActive]}
              onPress={() => setTab("documents")}
            >
              <Text style={[styles.tabText, tab === "documents" && styles.tabTextActive]}>
                Docs
              </Text>
            </Pressable>
          </View>

          {tab === "tasks" ? (
            <TasksSection leadId={leadId} />
          ) : tab === "calls" ? (
            <View style={styles.panel}>
              {(callsData?.items ?? []).length === 0 ? (
                <Text style={styles.empty}>No calls logged yet.</Text>
              ) : (
                (callsData?.items ?? []).map((call) => (
                  <View key={call.id} style={styles.callRow}>
                    <View>
                      <Text style={styles.callTitle}>
                        {call.direction === "incoming" ? "↓ Incoming" : "↑ Outgoing"} ·{" "}
                        {call.status}
                      </Text>
                      <Text style={styles.callMeta}>
                        {call.disposition ?? "—"} · {call.durationSeconds}s ·{" "}
                        {call.userName ?? "Agent"}
                      </Text>
                    </View>
                    <Text style={styles.callTime}>{formatRelativeTime(call.startedAt)}</Text>
                  </View>
                ))
              )}
            </View>
          ) : tab === "notes" ? (
            <View style={styles.panel}>
              <TextInput
                style={styles.noteInput}
                multiline
                placeholder="Add a note..."
                placeholderTextColor={colors.textMuted}
                value={noteText}
                onChangeText={setNoteText}
              />
              <Pressable
                style={styles.noteSave}
                disabled={addNote.isPending || !noteText.trim()}
                onPress={() => {
                  const text = noteText.trim();
                  if (!text) return;
                  addNote.mutate(text, {
                    onSuccess: () => {
                      setNoteText("");
                      setNoteSaved(true);
                      setTimeout(() => setNoteSaved(false), 2500);
                    },
                    onError: (err) => {
                      Alert.alert(
                        "Error",
                        err instanceof Error ? err.message : "Failed to save note",
                      );
                    },
                  });
                }}
              >
                <Text style={styles.noteSaveText}>
                  {addNote.isPending ? "Saving..." : "Save note"}
                </Text>
              </Pressable>
              {noteSaved ? <Text style={styles.noteToast}>Note saved</Text> : null}

              {lead.notes ? (
                <View style={styles.noteBlock}>
                  <Text style={styles.noteBlockTitle}>Lead notes</Text>
                  <Text style={styles.existingNote}>{lead.notes}</Text>
                </View>
              ) : null}

              {(lead.activities ?? []).length > 0 ? (
                <View style={styles.noteBlock}>
                  <Text style={styles.noteBlockTitle}>Activity</Text>
                  {lead.activities!.map((activity) => (
                    <View key={activity.id} style={styles.activityRow}>
                      <Text style={styles.activityMeta}>
                        {activity.userName ?? "Agent"} · {formatRelativeTime(activity.createdAt)}
                      </Text>
                      <Text style={styles.activityText}>{activityBody(activity)}</Text>
                    </View>
                  ))}
                </View>
              ) : !lead.notes ? (
                <Text style={styles.empty}>No notes yet.</Text>
              ) : null}
            </View>
          ) : tab === "visits" ? (
            <View style={styles.panel}>
              <Pressable
                style={styles.scheduleVisitBtn}
                onPress={() => setScheduleVisitVisible(true)}
              >
                <Text style={styles.scheduleVisitBtnText}>Schedule Site Visit</Text>
              </Pressable>
              {visitsPending ? (
                <Text style={styles.empty}>Loading site visits...</Text>
              ) : visitsError ? (
                <View>
                  <Text style={styles.empty}>Site visits could not be loaded.</Text>
                  <Pressable onPress={() => void refetchVisits()}>
                    <Text style={styles.scheduleVisitBtnText}>Retry</Text>
                  </Pressable>
                </View>
              ) : (visitsData?.items ?? []).length === 0 ? (
                <Text style={styles.empty}>No site visits scheduled.</Text>
              ) : (
                (visitsData?.items ?? []).map((visit) => {
                  const statusColor = visitStatusColor(visit.status);
                  return (
                    <Pressable
                      key={visit.id}
                      style={styles.visitRow}
                      onPress={() => setSelectedVisit(visit)}
                    >
                      <View style={styles.visitRowHeader}>
                        <Text style={styles.visitTitle}>
                          {visit.visitDate} · {formatVisitTime(visit.visitTime)}
                        </Text>
                        <View
                          style={[styles.visitStatusBadge, { backgroundColor: `${statusColor}22` }]}
                        >
                          <Text style={[styles.visitStatusText, { color: statusColor }]}>
                            {visitStatusLabel(visit.status)}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.visitMeta}>{visitLocation(visit)}</Text>
                      {visit.outcome || visit.durationMinutes ? (
                        <Text style={styles.visitMeta}>
                          {visit.outcome
                            ? (OUTCOME_LABELS[visit.outcome as VisitOutcome] ?? visit.outcome)
                            : "No outcome yet"}
                          {visit.durationMinutes ? ` · ${visit.durationMinutes} min` : ""}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })
              )}
            </View>
          ) : tab === "documents" ? (
            <LeadDocumentsSection
              leadId={leadId}
              leadName={`${lead.firstName} ${lead.lastName}`}
              leadPhone={lead.phone}
            />
          ) : null}
        </ScrollView>
        <View
          style={[
            styles.bottomActions,
            { paddingBottom: Math.max(insets.bottom, 8), flexDirection: "row", gap: 8 },
          ]}
        >
          <Pressable
            style={[styles.bottomCall, { flex: 1 }]}
            onPress={() => void dialWithConsentCheck("primary")}
          >
            <Text style={styles.bottomCallText}>Call</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Follow-up"
            style={[styles.bottomFollow, { flex: 1 }]}
            onPress={() => setFollowUpSheet(true)}
          >
            <Text style={styles.bottomFollowText}>Follow-up</Text>
          </Pressable>
        </View>
        <Modal
          visible={followUpSheet}
          animationType="slide"
          transparent
          onRequestClose={() => setFollowUpSheet(false)}
        >
          <Pressable
            accessibilityLabel="Close follow-up"
            onPress={() => setFollowUpSheet(false)}
            style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(28,36,48,0.45)" }}
          >
            <Pressable
              onPress={(event) => event.stopPropagation()}
              style={{
                backgroundColor: colors.card,
                borderTopLeftRadius: 20,
                borderTopRightRadius: 20,
                padding: 16,
                paddingBottom: Math.max(insets.bottom, 16),
              }}
            >
              <Text style={styles.followUpTitle}>
                Follow-up for {lead.firstName} {lead.lastName}
              </Text>
              <Text style={styles.followUpHint}>
                This uses the same follow-up schedule as this lead. Qualified and negotiation leads
                still need a future follow-up, an upcoming visit, or an exception.
              </Text>
              <FollowUpQuickPicker
                value={followUpAt ?? lead.nextFollowupAt}
                onChange={(iso) => {
                  setFollowUpAt(iso);
                  if (!iso) {
                    updateLead.mutate(
                      { leadId, payload: { nextFollowupAt: null } },
                      {
                        onError: (err) =>
                          Alert.alert(
                            "Error",
                            err instanceof Error ? err.message : "Failed to clear follow-up.",
                          ),
                      },
                    );
                    return;
                  }
                  updateFollowUp.mutate(
                    { nextFollowupAt: iso },
                    {
                      onSuccess: () => setFollowUpSheet(false),
                      onError: (err) =>
                        Alert.alert(
                          "Error",
                          err instanceof Error ? err.message : "Failed to update follow-up.",
                        ),
                    },
                  );
                }}
              />
            </Pressable>
          </Pressable>
        </Modal>
        {canSwipe ? (
          <View style={[styles.swipeHint, { bottom: 12 + insets.bottom }]}>
            <Ionicons name="arrow-back" size={14} color={colors.textMuted} />
            <Text style={styles.swipeHintText}>Swipe for prev / next lead</Text>
            <Ionicons name="arrow-forward" size={14} color={colors.textMuted} />
          </View>
        ) : null}
      </View>

      {dialerLog.autoLoggedCall ? (
        <View
          style={[styles.callLoggedToast, { bottom: 80 + insets.bottom }]}
          testID="auto-call-toast"
        >
          <Text style={styles.callLoggedToastText}>
            Call recorded automatically ·{" "}
            {dialerLog.autoLoggedCall.outcome === "answered" ? "Answered" : "No answer"} ·{" "}
            {dialerLog.autoLoggedCall.durationSeconds}s
          </Text>
        </View>
      ) : null}

      <UpdateLeadStatusSheet
        visible={statusSheetVisible}
        currentStatus={lead.leadStatus}
        currentAssigneeId={lead.assignedUser?.id ?? null}
        defaultAssigneeId={lead.assignedUser?.id ?? getCurrentUserId()}
        assigneeOptions={canReassign ? (teamMembers.data?.items ?? []) : []}
        assigneeLabel={sessionUser?.role === "agent" ? "Return to admin" : "Assign to"}
        isSaving={updateLead.isPending || updateFollowUp.isPending || addNote.isPending}
        onClose={() => {
          setStatusSheetOpen(false);
          setStatusSheetAfterCall(false);
          dialerLog.clearAutoLoggedCall();
        }}
        onSave={(payload) => void handleStatusSave(payload)}
      />

      {savedToast ? (
        <View style={[styles.callLoggedToast, { bottom: 24 + insets.bottom }]}>
          <Text style={styles.callLoggedToastText} testID="lead-status-toast">
            {savedToast}
          </Text>
        </View>
      ) : null}

      <ScheduleVisitSheet
        visible={scheduleVisitVisible}
        leadId={leadId}
        leadName={`${lead.firstName} ${lead.lastName}`}
        leadPhone={lead.phone}
        onClose={() => setScheduleVisitVisible(false)}
        onScheduled={() => {
          void refetchVisits();
        }}
      />

      <VisitDetailSheet
        visit={selectedVisit}
        visible={Boolean(selectedVisit)}
        onClose={() => setSelectedVisit(null)}
        onCompleted={() => void refetchVisits()}
      />

      {lead.phone ? (
        <WhatsAppTemplateSheet
          visible={whatsappSheetVisible}
          phone={lead.phone}
          leadId={lead.id}
          leadName={`${lead.firstName} ${lead.lastName}`.trim()}
          agentName={sessionUser?.name ?? "PropNinja"}
          projectName={linkedUnit?.projectName ?? lead.projectName}
          unitNumber={linkedUnit?.unitNumber}
          priceListedRs={
            linkedUnit?.priceListedRs != null ? String(linkedUnit.priceListedRs) : undefined
          }
          templates={messageTemplates.data?.items ?? []}
          isLoading={messageTemplates.isLoading}
          onClose={() => setWhatsappSheetVisible(false)}
        />
      ) : null}

      <LeadEditModal
        visible={editVisible}
        lead={lead}
        isSaving={updateLead.isPending}
        onClose={() => setEditVisible(false)}
        onSave={(payload) => {
          updateLead.mutate(
            { leadId: lead.id, payload },
            {
              onSuccess: async () => {
                setEditVisible(false);
                await refetch();
              },
              onError: (err) => {
                Alert.alert("Error", err instanceof Error ? err.message : "Failed to update lead.");
              },
            },
          );
        }}
      />
    </>
  );
}

const META_BLUE = "#1877F2";

function LeadSourceBadge({
  leadSource,
  adAttribution,
}: {
  leadSource: string | null | undefined;
  adAttribution: LeadDetail["adAttribution"];
}) {
  const { colors, styles } = useScreenTheme();

  const hasAttribution = Boolean(
    adAttribution &&
      (adAttribution.campaignName ||
        adAttribution.adsetName ||
        adAttribution.adName ||
        adAttribution.formName ||
        adAttribution.pageName),
  );
  const sourceLabel = formatLeadSourceDisplay(leadSource);
  const isMeta = isMetaLeadSource(leadSource) || hasAttribution;

  // stability-allow-null: optional attribution row, the lead screen still renders
  if (!sourceLabel && !hasAttribution) return null;

  if (isMeta) {
    return (
      <View style={[styles.sourceCard, styles.sourceCardMeta]}>
        <View style={styles.sourceHeader}>
          <Ionicons name="logo-facebook" size={18} color={META_BLUE} />
          <Text style={styles.sourceHeaderText}>Meta Ads</Text>
        </View>
        {adAttribution?.campaignName ? (
          <Text style={styles.sourceCampaign} numberOfLines={1}>
            {adAttribution.campaignName}
          </Text>
        ) : null}
        {adAttribution?.adsetName ? (
          <Text style={styles.sourceMuted} numberOfLines={1}>
            {adAttribution.adsetName}
          </Text>
        ) : null}
        {adAttribution?.formName ? (
          <Text style={styles.sourceMuted} numberOfLines={1}>
            Form: {adAttribution.formName}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.sourceCard, styles.sourceCardOther]}>
      <View style={styles.sourceHeader}>
        <Ionicons name="globe-outline" size={18} color={colors.textMuted} />
        <Text style={styles.sourceHeaderText}>{sourceLabel}</Text>
      </View>
    </View>
  );
}

function channelStatusLabel(consent: boolean | null) {
  if (consent === true) return { text: "Allowed", color: colors.success };
  if (consent === false) return { text: "Not allowed", color: colors.danger };
  return { text: "Unknown", color: colors.textMuted };
}

function TcfConsentSection({
  callConsent,
  smsConsent,
  emailConsent,
  isSaving,
  onSetCallConsent,
}: {
  callConsent: boolean | null;
  smsConsent: boolean | null;
  emailConsent: boolean | null;
  isSaving: boolean;
  onSetCallConsent: (consented: boolean) => void;
}) {
  const { styles } = useScreenTheme();

  const sms = channelStatusLabel(smsConsent);
  const email = channelStatusLabel(emailConsent);

  return (
    <View style={styles.consentCard}>
      <Text style={styles.consentTitle}>Consent</Text>
      <Text style={styles.consentSubtitle}>Call consent can be updated from the field.</Text>

      <Text style={styles.consentChannelLabel}>Call</Text>
      <View style={styles.consentActions}>
        <Pressable
          style={[
            styles.consentButton,
            callConsent === true && styles.consentButtonActiveOk,
            isSaving && styles.consentButtonDisabled,
          ]}
          disabled={isSaving}
          onPress={() => onSetCallConsent(true)}
        >
          <Text
            style={[
              styles.consentButtonText,
              callConsent === true && styles.consentButtonTextActiveOk,
            ]}
          >
            OK to call
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.consentButton,
            callConsent === false && styles.consentButtonActiveBlock,
            isSaving && styles.consentButtonDisabled,
          ]}
          disabled={isSaving}
          onPress={() => onSetCallConsent(false)}
        >
          <Text
            style={[
              styles.consentButtonText,
              callConsent === false && styles.consentButtonTextActiveBlock,
            ]}
          >
            Do not call
          </Text>
        </Pressable>
      </View>

      <View style={styles.consentReadRow}>
        <Text style={styles.consentReadLabel}>SMS</Text>
        <Text style={[styles.consentReadValue, { color: sms.color }]}>{sms.text}</Text>
      </View>
      <View style={styles.consentReadRow}>
        <Text style={styles.consentReadLabel}>Email</Text>
        <Text style={[styles.consentReadValue, { color: email.color }]}>{email.text}</Text>
      </View>
    </View>
  );
}

function Badge({ label }: { label: string }) {
  const { styles } = useScreenTheme();

  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  const { styles } = useScreenTheme();

  return (
    <View style={styles.summaryCard}>
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    bottomActions: {
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.card,
    },
    bottomCall: {
      minHeight: 48,
      borderRadius: 12,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    bottomCallText: { color: "#fff", fontWeight: "700", fontSize: 16 },
    bottomFollow: {
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      alignItems: "center",
      justifyContent: "center",
    },
    bottomFollowText: { color: colors.text, fontWeight: "700", fontSize: 16 },
    scroll: { flex: 1 },
    content: { padding: spacing.md },
    center: {
      flex: 1,
      backgroundColor: colors.background,
      alignItems: "center",
      justifyContent: "center",
    },
    profileCard: {
      backgroundColor: colors.sticky,
      borderWidth: 2,
      borderColor: colors.border,
      padding: spacing.sm,
      marginBottom: spacing.md,
      ...shadows.neu,
    },
    profileCardInner: {
      backgroundColor: colors.card,
      borderWidth: 2,
      borderColor: colors.border,
      padding: spacing.md,
    },
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
      marginBottom: 8,
    },
    leadCode: {
      color: colors.primary,
      fontSize: 13,
      fontWeight: "800",
      letterSpacing: 0.6,
      marginBottom: 4,
    },
    title: { ...typography.subheading, color: colors.text, flexShrink: 1, fontSize: 22 },
    projectEnquiry: {
      marginTop: 4,
      marginBottom: 10,
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderWidth: 2,
      borderColor: colors.border,
      backgroundColor: "#E7F0FF",
    },
    projectEnquiryLabel: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: "700",
      letterSpacing: 0.4,
      textTransform: "uppercase",
    },
    projectEnquiryValue: { color: colors.text, fontSize: 16, fontWeight: "800", marginTop: 2 },
    statusChip: {
      backgroundColor: "#dbeafe",
      borderWidth: 2,
      borderColor: colors.border,
      borderRadius: radii.pill,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    statusChipText: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    changeStatusBtn: {
      backgroundColor: colors.primary,
      borderRadius: radii.pill,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    changeStatusBtnText: {
      color: "#fff",
      fontSize: 12,
      fontWeight: "700",
    },
    tempChip: {
      alignSelf: "flex-start",
      backgroundColor: colors.sticky,
      borderWidth: 2,
      borderColor: colors.border,
      borderRadius: radii.pill,
      paddingHorizontal: 10,
      paddingVertical: 4,
      marginBottom: spacing.sm,
    },
    tempChipText: {
      color: colors.text,
      fontSize: 12,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    infoRow: { marginBottom: 8 },
    infoLabel: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: "800",
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
    infoValue: { color: colors.text, fontSize: 20, fontWeight: "700", marginTop: 2 },
    assignedRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 2 },
    claimButton: {
      backgroundColor: colors.primary,
      borderRadius: radii.sm,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderWidth: 2,
      borderColor: colors.border,
      ...shadows.neuSm,
    },
    claimButtonText: { color: "#fff", fontSize: 12, fontWeight: "800" },
    badgesRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
    badge: {
      backgroundColor: colors.card,
      borderRadius: radii.pill,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderWidth: 2,
      borderColor: colors.border,
    },
    badgeText: { color: colors.text, fontSize: 12, fontWeight: "700" },
    callHint: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 18,
      marginBottom: spacing.md,
      marginTop: -4,
    },
    consentCard: {
      ...neuCard,
      backgroundColor: colors.card,
      borderColor: colors.border,
      padding: spacing.md,
      marginBottom: spacing.md,
    },
    consentTitle: {
      ...typography.subheading,
      color: colors.text,
      fontSize: 16,
    },
    consentSubtitle: {
      color: colors.textMuted,
      fontSize: 12,
      marginTop: 4,
      marginBottom: spacing.sm,
    },
    consentChannelLabel: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: "800",
      textTransform: "uppercase",
      letterSpacing: 0.5,
      marginBottom: spacing.sm,
    },
    consentActions: {
      flexDirection: "row",
      gap: spacing.sm,
      marginBottom: spacing.md,
    },
    consentButton: {
      flex: 1,
      borderRadius: radii.sm,
      borderWidth: 2,
      borderColor: colors.border,
      paddingVertical: 10,
      paddingHorizontal: spacing.sm,
      alignItems: "center",
      backgroundColor: colors.card,
      ...shadows.neuSm,
    },
    consentButtonActiveOk: {
      borderColor: colors.border,
      backgroundColor: "#dcfce7",
    },
    consentButtonActiveBlock: {
      borderColor: colors.border,
      backgroundColor: "#fee2e2",
    },
    consentButtonDisabled: { opacity: 0.6 },
    consentButtonText: {
      color: colors.textMuted,
      fontSize: 13,
      fontWeight: "800",
      textAlign: "center",
    },
    consentButtonTextActiveOk: { color: colors.success },
    consentButtonTextActiveBlock: { color: colors.danger },
    consentReadRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 8,
      borderTopWidth: 2,
      borderTopColor: colors.border,
    },
    consentReadLabel: { color: colors.text, fontSize: 14, fontWeight: "700" },
    consentReadValue: { fontSize: 13, fontWeight: "700" },
    summaryRow: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md },
    summaryCard: {
      flex: 1,
      ...neuCard,
      backgroundColor: colors.card,
      borderColor: colors.border,
      padding: spacing.sm,
    },
    summaryValue: { color: colors.text, fontSize: 16, fontWeight: "800" },
    summaryLabel: {
      color: colors.textMuted,
      fontSize: 10,
      fontWeight: "800",
      textTransform: "uppercase",
      marginTop: 4,
    },
    sourceCard: {
      marginTop: spacing.md,
      marginBottom: spacing.sm,
      backgroundColor: colors.card,
      borderRadius: radii.md,
      borderWidth: 2,
      borderColor: colors.border,
      borderLeftWidth: 4,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      gap: 2,
    },
    sourceCardMeta: { borderLeftColor: META_BLUE },
    sourceCardOther: { borderLeftColor: colors.textMuted },
    sourceHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
    sourceHeaderText: { color: colors.text, fontWeight: "800", fontSize: 13 },
    sourceCampaign: { color: colors.text, fontWeight: "700", fontSize: 14, marginTop: 4 },
    sourceMuted: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
    tabs: {
      flexDirection: "row",
      backgroundColor: colors.card,
      borderWidth: 2,
      borderColor: colors.border,
      padding: 4,
      marginBottom: spacing.sm,
      ...shadows.neuSm,
    },
    tab: { flex: 1, paddingVertical: 10, alignItems: "center", borderRadius: radii.sm },
    tabActive: {
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: colors.border,
    },
    tabText: {
      color: colors.textMuted,
      fontWeight: "700",
      fontSize: 12,
      textTransform: "uppercase",
    },
    tabTextActive: { color: "#fff", fontWeight: "800" },
    panel: {
      ...neuCard,
      backgroundColor: colors.card,
      borderColor: colors.border,
      padding: spacing.md,
    },
    callRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 12,
      paddingVertical: 10,
      borderBottomWidth: 2,
      borderBottomColor: colors.border,
    },
    callTitle: { color: colors.text, fontWeight: "700", textTransform: "capitalize" },
    callMeta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
    callTime: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
    empty: { color: colors.textMuted, textAlign: "center", fontWeight: "600" },
    noteInput: {
      minHeight: 120,
      borderRadius: radii.sm,
      borderWidth: 2,
      borderColor: colors.border,
      padding: spacing.sm,
      color: colors.text,
      backgroundColor: colors.card,
      textAlignVertical: "top",
      ...shadows.neuSm,
    },
    noteSave: {
      marginTop: spacing.sm,
      alignSelf: "flex-start",
      backgroundColor: colors.primary,
      borderRadius: radii.sm,
      borderWidth: 2,
      borderColor: colors.border,
      paddingHorizontal: 14,
      paddingVertical: 10,
      ...shadows.neuSm,
    },
    noteSaveText: { color: "#fff", fontWeight: "800" },
    noteToast: {
      marginTop: spacing.sm,
      color: colors.primary,
      fontSize: 13,
      fontWeight: "700",
    },
    callLoggedToast: {
      position: "absolute",
      alignSelf: "center",
      backgroundColor: colors.text,
      borderWidth: 2,
      borderColor: colors.border,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: radii.sm,
      zIndex: 100,
      ...shadows.neu,
    },
    callLoggedToastText: { color: colors.sticky, fontWeight: "800", fontSize: 14 },
    noteBlock: { marginTop: spacing.md },
    noteBlockTitle: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: "800",
      textTransform: "uppercase",
      letterSpacing: 0.5,
      marginBottom: spacing.sm,
    },
    existingNote: { color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: "500" },
    activityRow: {
      paddingVertical: spacing.sm,
      borderBottomWidth: 2,
      borderBottomColor: colors.border,
    },
    activityMeta: { color: colors.textMuted, fontSize: 12, marginBottom: 4, fontWeight: "600" },
    activityText: { color: colors.text, fontSize: 14, lineHeight: 20 },
    scoreChip: {
      alignSelf: "flex-start",
      borderRadius: radii.pill,
      borderWidth: 2,
      borderColor: colors.border,
      paddingHorizontal: 10,
      paddingVertical: 4,
      marginTop: spacing.xs,
    },
    scoreChipText: { fontSize: 12, fontWeight: "800" },
    linkedUnitCard: {
      ...neuCard,
      backgroundColor: colors.card,
      borderColor: colors.border,
      padding: spacing.md,
      marginBottom: spacing.md,
    },
    linkedUnitHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: spacing.xs,
    },
    linkedUnitTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    linkedUnitStatus: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "capitalize",
    },
    linkedUnitProject: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "700",
    },
    linkedUnitMeta: {
      color: colors.textMuted,
      fontSize: 13,
      marginTop: 2,
    },
    linkedUnitRef: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: "600",
      marginTop: spacing.xs,
      fontFamily: "monospace",
    },
    followUpCard: {
      ...neuCard,
      backgroundColor: colors.card,
      borderColor: colors.border,
      padding: spacing.md,
      marginBottom: spacing.md,
    },
    followUpTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "800",
      textTransform: "uppercase",
      marginBottom: spacing.sm,
    },
    followUpHint: {
      color: colors.textMuted,
      fontSize: 12,
      marginBottom: spacing.sm,
    },
    scheduleVisitBtn: {
      alignSelf: "flex-start",
      backgroundColor: colors.primary,
      borderRadius: radii.sm,
      borderWidth: 2,
      borderColor: colors.border,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      marginBottom: spacing.md,
      ...shadows.neuSm,
    },
    scheduleVisitBtnText: { color: "#fff", fontWeight: "800" },
    visitRow: {
      paddingVertical: spacing.sm,
      borderBottomWidth: 2,
      borderBottomColor: colors.border,
      gap: 4,
    },
    visitRowHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
    },
    visitStatusBadge: { borderRadius: radii.pill, paddingHorizontal: 8, paddingVertical: 3 },
    visitStatusText: { fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
    visitTitle: { color: colors.text, fontWeight: "700", flex: 1 },
    visitMeta: {
      color: colors.textMuted,
      fontSize: 12,
      marginTop: 2,
      textTransform: "capitalize",
      fontWeight: "600",
    },
    errorText: { color: colors.danger, fontWeight: "700" },
    headerActions: { flexDirection: "row", alignItems: "center", gap: 4, marginRight: 4 },
    headerNavBtn: { padding: 4 },
    swipeHint: {
      position: "absolute",
      left: spacing.md,
      right: spacing.md,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: radii.pill,
      backgroundColor: colors.card,
      borderWidth: 2,
      borderColor: colors.border,
      ...shadows.neuSm,
    },
    swipeHintText: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: "700",
    },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
