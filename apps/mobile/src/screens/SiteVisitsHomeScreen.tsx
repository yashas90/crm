import { ScreenScaffold } from "@/components/ScreenScaffold";
import { SiteVisitCard } from "@/components/site-visits/SiteVisitCard";
import { UpdateVisitSheet } from "@/components/site-visits/UpdateVisitSheet";
import { VisitDetailSheet } from "@/components/site-visits/VisitDetailSheet";
import { VisitLiveSheet } from "@/components/site-visits/VisitLiveSheet";
import { EmptyState } from "@/components/ui/EmptyState";
import { ListSkeleton } from "@/components/ui/Skeleton";
import { useIsManager } from "@/hooks/use-role";
import { type SiteVisit, useManagerVisitBoard, useSiteVisits } from "@/hooks/use-site-visits";
import { useTeamMembers } from "@/hooks/use-users";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useRefreshOnFocus } from "@/hooks/useRefreshOnFocus";
import { FLAT_LIST_PERF } from "@/lib/flatList";
import { flushVisitPayloadQueue } from "@/lib/siteVisitOfflineQueue";
import { groupVisitsByDay, scheduledVisitRange } from "@/lib/visitDayGroups";
import type { VisitsStackParamList } from "@/navigation/types";
import { useTheme } from "@/providers/theme-provider";
import { colors, radii, shadows, spacing, typography } from "@/theme";
import { TAB_BAR_SCROLL_PADDING } from "@/theme/layout";
import NetInfo from "@react-native-community/netinfo";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AppState,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = NativeStackScreenProps<VisitsStackParamList, "SiteVisitsHomeScreen">;

function FilterChip({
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
    <Pressable style={[styles.chip, active && styles.chipActive]} onPress={onPress}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export function SiteVisitsHomeScreen({ navigation }: Props) {
  const { colors, styles } = useScreenTheme();

  const insets = useSafeAreaInsets();
  const isManager = useIsManager();
  const members = useTeamMembers();
  const [agentFilter, setAgentFilter] = useState<string | undefined>(undefined);
  const [agentPickerOpen, setAgentPickerOpen] = useState(false);
  const [selectedVisit, setSelectedVisit] = useState<SiteVisit | null>(null);
  const [liveVisit, setLiveVisit] = useState<SiteVisit | null>(null);
  const [updateVisit, setUpdateVisit] = useState<SiteVisit | null>(null);
  const board = useManagerVisitBoard(isManager);
  const range = useMemo(() => scheduledVisitRange(), []);
  const listParams = useMemo(
    () => ({
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
      agentId: isManager ? agentFilter : undefined,
      page: 1,
      pageSize: 200,
    }),
    [agentFilter, isManager, range.dateFrom, range.dateTo],
  );
  const scheduledVisits = useSiteVisits(listParams);
  const rows = useMemo(
    () => groupVisitsByDay(scheduledVisits.data?.items ?? [], range.today),
    [range.today, scheduledVisits.data?.items],
  );
  const scheduledCount = rows.filter((row) => row.kind === "visit").length;

  const refetch = useCallback(() => scheduledVisits.refetch(), [scheduledVisits]);
  const pull = usePullToRefresh("site-visits", refetch);
  useRefreshOnFocus(refetch);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void flushVisitPayloadQueue();
    });
    const net = NetInfo.addEventListener((state) => {
      if (state.isConnected) void flushVisitPayloadQueue();
    });
    return () => {
      sub.remove();
      net();
    };
  }, []);

  const agentLabel =
    !isManager || !agentFilter
      ? isManager
        ? "All agents"
        : "My visits"
      : (members.data?.items.find((m) => m.id === agentFilter)?.name ?? "Agent");

  const visitSummary = `${scheduledCount} scheduled${
    board.data
      ? ` · in ${board.data.counts.checkedIn} · done ${board.data.counts.completed} · no-show ${board.data.counts.noShow}`
      : ""
  }`;

  return (
    <ScreenScaffold title="Site Visits" subtitle={visitSummary}>
      {isManager ? (
        <View style={styles.filterRow}>
          <FilterChip
            label="All agents"
            active={!agentFilter}
            onPress={() => setAgentFilter(undefined)}
          />
          <Pressable style={styles.agentPicker} onPress={() => setAgentPickerOpen(true)}>
            <Text style={styles.agentPickerText}>{agentLabel}</Text>
            <Text style={styles.agentPickerHint}>Agent ▾</Text>
          </Pressable>
        </View>
      ) : null}

      <FlatList
        style={{ flex: 1 }}
        data={rows}
        keyExtractor={(item) => (item.kind === "day" ? `day-${item.date}` : item.visit.id)}
        {...FLAT_LIST_PERF}
        contentContainerStyle={{ paddingBottom: TAB_BAR_SCROLL_PADDING + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={pull.refreshing}
            onRefresh={() => void pull.onRefresh()}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <>
            <Pressable
              style={styles.calendarBanner}
              onPress={() => navigation.navigate("SiteVisitsCalendarScreen")}
            >
              <Text style={styles.calendarBannerTitle}>Open calendar</Text>
              <Text style={styles.calendarBannerHint}>
                Week and month view of all scheduled visits
              </Text>
            </Pressable>
            {scheduledVisits.isLoading && !scheduledVisits.data ? <ListSkeleton rows={3} /> : null}
            {scheduledVisits.isError && !scheduledVisits.data ? (
              <EmptyState
                icon="cloud-offline-outline"
                title="Could not load visits"
                message="Pull to refresh or try again."
              />
            ) : null}
          </>
        }
        ListEmptyComponent={
          scheduledCount === 0 && !scheduledVisits.isLoading && !scheduledVisits.isError ? (
            <EmptyState
              icon="calendar-outline"
              title="No scheduled visits"
              message="Each day's scheduled site visits will appear here."
            />
          ) : null
        }
        renderItem={({ item }) =>
          item.kind === "day" ? (
            <Text style={styles.sectionTitle}>
              {item.title} · {item.count} scheduled
            </Text>
          ) : (
            <View style={styles.listItem}>
              <SiteVisitCard
                visit={item.visit}
                showAgent={isManager}
                showUpdate
                onPress={() => setUpdateVisit(item.visit)}
              />
            </View>
          )
        }
      />

      <UpdateVisitSheet
        visit={updateVisit}
        visible={Boolean(updateVisit)}
        onClose={() => setUpdateVisit(null)}
        onUpdated={() => void refetch()}
        onCheckIn={(visit) => setLiveVisit(visit)}
      />

      <VisitLiveSheet
        visit={liveVisit}
        visible={Boolean(liveVisit)}
        onClose={() => setLiveVisit(null)}
        onChanged={() => void refetch()}
      />

      <VisitDetailSheet
        visit={selectedVisit}
        visible={Boolean(selectedVisit)}
        onClose={() => setSelectedVisit(null)}
        onCompleted={() => void refetch()}
      />

      <Modal visible={agentPickerOpen} transparent animationType="fade">
        <Pressable style={styles.modalBackdrop} onPress={() => setAgentPickerOpen(false)}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Filter by agent</Text>
            {(members.data?.items ?? []).map((member) => (
              <Pressable
                key={member.id}
                style={styles.modalOption}
                onPress={() => {
                  setAgentFilter(member.id);
                  setAgentPickerOpen(false);
                }}
              >
                <Text style={styles.modalOptionText}>{member.name}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </ScreenScaffold>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.xs },
    title: { ...typography.heading, color: colors.text, fontSize: 22 },
    subtitle: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
    filterRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.sm,
      alignItems: "center",
    },
    chip: {
      borderRadius: radii.pill,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: colors.card,
      borderWidth: 2,
      borderColor: colors.border,
      ...shadows.neuSm,
    },
    chipActive: { backgroundColor: "#dbeafe", borderColor: colors.primary },
    chipText: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
    chipTextActive: { color: colors.primary },
    agentPicker: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    agentPickerText: { color: colors.text, fontSize: 12, fontWeight: "600" },
    agentPickerHint: { color: colors.textMuted, fontSize: 11 },
    calendarBanner: {
      marginHorizontal: spacing.md,
      marginTop: spacing.sm,
      marginBottom: spacing.md,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    calendarBannerTitle: { color: colors.primary, fontWeight: "800", fontSize: 15 },
    calendarBannerHint: { color: colors.textMuted, fontSize: 12, marginTop: 4 },
    sectionTitle: {
      color: colors.text,
      fontWeight: "800",
      fontSize: 14,
      paddingHorizontal: spacing.md,
      marginBottom: spacing.sm,
    },
    listItem: { paddingHorizontal: spacing.md, marginBottom: spacing.sm },
    modalBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.55)",
      justifyContent: "flex-end",
    },
    modalSheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: radii.lg,
      borderTopRightRadius: radii.lg,
      padding: spacing.lg,
      maxHeight: "70%",
    },
    modalTitle: { color: colors.text, fontSize: 18, fontWeight: "700", marginBottom: spacing.sm },
    modalOption: {
      paddingVertical: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    modalOptionText: { color: colors.text, fontSize: 16 },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
