import { LeadFilterSheet } from "@/components/LeadFilterSheet";
import { LeadListItem } from "@/components/LeadListItem";
import { LeadsSearchBar } from "@/components/LeadsSearchBar";
import { ScreenScaffold } from "@/components/ScreenScaffold";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { QueryErrorBanner } from "@/components/ui/QueryErrorBanner";
import { ListSkeleton } from "@/components/ui/Skeleton";
import { type LeadRow, type LeadsQuery, useInfiniteLeads, useLeads } from "@/hooks/use-leads";
import { useIsAgent } from "@/hooks/use-role";
import { useBoundedWait } from "@/hooks/useBoundedWait";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useRefreshOnFocus } from "@/hooks/useRefreshOnFocus";
import { getCurrentUserId } from "@/lib/auth";
import { FLAT_LIST_PERF } from "@/lib/flatList";
import { buildLeadBrowserParams } from "@/lib/lead-browser";
import { flattenLeadPages } from "@/lib/lead-list";
import {
  type MobileLeadFilters,
  clearMobileLeadFilters,
  composeMobileLeadListQuery,
  countActiveMobileLeadFilters,
  defaultMobileLeadFilters,
} from "@/lib/leads-advanced-filters";
import {
  MOBILE_LEAD_STAGES,
  type MobileLeadsStage,
  defaultMobileLeadsStage,
  stageForFilterStatus,
} from "@/lib/leads-stage";
import { leadsListPhase } from "@/lib/leadsListPhase";
import { queryErrorMessage } from "@/lib/query-errors";
import type { LeadsStackParamList } from "@/navigation/types";
import { useTheme } from "@/providers/theme-provider";
import { colors, radii, shadows, spacing, typography } from "@/theme";
import { TAB_BAR_HEIGHT, TAB_BAR_SCROLL_PADDING } from "@/theme/layout";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  type ListRenderItem,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = NativeStackScreenProps<LeadsStackParamList, "LeadsScreen">;

function leadKeyExtractor(item: LeadRow) {
  return item.id;
}

export function LeadsScreen({ navigation }: Props) {
  const { colors, styles } = useScreenTheme();

  const isAgent = useIsAgent();
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [stage, setStage] = useState<MobileLeadsStage>(() => defaultMobileLeadsStage());
  const [leadFilters, setLeadFilters] = useState<MobileLeadFilters>(() =>
    defaultMobileLeadFilters(isAgent),
  );
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [searchReset, setSearchReset] = useState(0);
  const insets = useSafeAreaInsets();
  const fabBottom = TAB_BAR_HEIGHT + insets.bottom + spacing.md;
  const listBottomPadding = TAB_BAR_SCROLL_PADDING + insets.bottom + 72;

  const onDebouncedSearchChange = useCallback((value: string) => {
    setDebouncedSearch(value);
  }, []);

  const onOpenFilters = useCallback(() => {
    setFilterSheetOpen(true);
  }, []);

  const onCloseFilters = useCallback(() => {
    setFilterSheetOpen(false);
  }, []);

  const queryParams = useMemo(
    () =>
      composeMobileLeadListQuery({
        stage,
        filters: leadFilters,
        search: debouncedSearch,
        isAgent,
        userId: getCurrentUserId(),
      }) as Omit<LeadsQuery, "page">,
    [debouncedSearch, stage, leadFilters, isAgent],
  );

  const onApplyFilters = useCallback(
    (next: MobileLeadFilters) => {
      const ownership = next.scope === "all" || next.scope === "my" || next.scope === "teams";
      if (next.scope !== leadFilters.scope && ownership) {
        setStage(stageForFilterStatus(next.status));
      }
      setLeadFilters(next);
    },
    [leadFilters.scope],
  );

  const onClearFilters = useCallback(() => {
    setLeadFilters((current) => clearMobileLeadFilters(current));
    setStage("all");
    setDebouncedSearch("");
    setSearchReset((current) => current + 1);
    setFilterSheetOpen(false);
  }, []);

  const onSelectStage = useCallback((next: MobileLeadsStage) => {
    setStage(next);
    setLeadFilters((current) => (current.status ? { ...current, status: "" } : current));
  }, []);

  const activeFilterCount = countActiveMobileLeadFilters(leadFilters, { isAgent });

  const {
    data,
    isPending,
    isFetching,
    isError,
    refetch,
    isRefetching,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteLeads(queryParams);
  useRefreshOnFocus(refetch);
  const listRef = useRef<FlatList<LeadRow>>(null);
  const atTopRef = useRef(true);
  const seenHeadRef = useRef<string | null>(null);
  const [newLeadsAvailable, setNewLeadsAvailable] = useState(false);
  const priorityQueue = queryParams.orderByFollowUp === "true";
  const head = useLeads(
    { ...queryParams, page: "1", pageSize: "1" },
    { refetchInterval: priorityQueue ? false : 60_000 },
  );

  const listQueryKey = JSON.stringify(queryParams);
  useEffect(() => {
    seenHeadRef.current = null;
    setNewLeadsAvailable(false);
  }, [listQueryKey]);

  useEffect(() => {
    const top = head.data?.items[0];
    const signature = top ? `${top.id}:${top.enquiryAt ?? ""}` : "";
    if (!signature) return;
    if (seenHeadRef.current === null) {
      seenHeadRef.current = signature;
      return;
    }
    if (seenHeadRef.current === signature) return;
    seenHeadRef.current = signature;
    if (!priorityQueue && atTopRef.current) {
      void refetch();
      return;
    }
    setNewLeadsAvailable(true);
  }, [head.data, priorityQueue, refetch]);

  const visibleLeads = useMemo(() => flattenLeadPages(data?.pages), [data?.pages]);

  const total = data?.pages[0]?.total ?? visibleLeads.length;
  const [loadAttempt, setLoadAttempt] = useState(0);
  const waitingForFirstPage = !data && (isPending || isFetching);
  const stalled = useBoundedWait(waitingForFirstPage, 15_000, loadAttempt);
  const phase = leadsListPhase({
    hasData: Boolean(data),
    isError,
    isFetching,
    isPending,
    stalled,
  });
  const showInitialLoading = phase === "loading";

  const onPressLead = useCallback(
    (leadId: string) => {
      navigation.navigate("LeadDetailScreen", buildLeadBrowserParams(visibleLeads, leadId));
    },
    [navigation, visibleLeads],
  );

  const renderItem: ListRenderItem<LeadRow> = useCallback(
    ({ item }) => (
      <LeadListItem lead={item} onPress={onPressLead} highlightQuery={debouncedSearch} />
    ),
    [debouncedSearch, onPressLead],
  );

  const onEndReached = useCallback(() => {
    // Refresh replaces pages. Ignore end-reached while that replace is in flight
    // so it cannot append another copy of the current page.
    if (isRefetching || !hasNextPage || isFetchingNextPage) return;
    void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isRefetching, fetchNextPage]);

  const pull = usePullToRefresh("leads", () => refetch());
  const onRefresh = useCallback(() => {
    void pull.onRefresh();
  }, [pull]);

  const onCreateLead = useCallback(() => {
    navigation.navigate("LeadCreateScreen");
  }, [navigation]);

  const emptyTitle =
    stage === "new"
      ? "No New leads"
      : stage === "pending"
        ? "No Pending leads"
        : stage === "active"
          ? "No Active leads"
          : "No leads found";
  const emptyMessage =
    stage === "new"
      ? "New is the stored New status, including leads older than 24 hours. Last 24 Hours is a separate date filter."
      : stage === "pending"
        ? "Pending is the stored Contacted status with no follow-up."
        : stage === "all"
          ? "This view includes every status in the selected ownership scope."
          : "Try a different filter or create a new lead.";
  const emptyActionLabel = stage === "all" ? "Create lead" : "Show all leads";
  const onEmptyAction = stage === "all" ? onCreateLead : () => onSelectStage("all");

  const listHeaderExtra = useMemo(
    () => (
      <View style={styles.chipsRow}>
        {MOBILE_LEAD_STAGES.map((item) => (
          <Pressable
            key={item.id}
            style={[styles.chip, stage === item.id && styles.chipActive]}
            onPress={() => onSelectStage(item.id)}
          >
            <Text style={[styles.chipText, stage === item.id && styles.chipTextActive]}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
    ),
    [onSelectStage, stage, styles],
  );

  // Keep chrome visible on errors — only block the list when we have no data at all.
  const listSubtitle = showInitialLoading
    ? "Loading…"
    : isAgent || leadFilters.scope === "my"
      ? `${total} assigned to you`
      : `${total} total`;

  if (phase === "error") {
    return (
      <ScreenScaffold title="Leads">
        <ErrorState
          title="Could not load leads"
          message={
            stalled && !isError
              ? "Leads took too long to load. Pull to try again."
              : queryErrorMessage(error)
          }
          onRetry={() => {
            setLoadAttempt((current) => current + 1);
            void refetch();
          }}
        />
      </ScreenScaffold>
    );
  }

  const showStaleBanner = isError && Boolean(data);

  return (
    <ScreenScaffold title="Leads" subtitle={listSubtitle}>
      <View style={styles.container}>
        {showStaleBanner ? (
          <QueryErrorBanner message={queryErrorMessage(error)} onRetry={() => void refetch()} />
        ) : null}

        <LeadsSearchBar
          key={searchReset}
          activeFilterCount={activeFilterCount}
          onDebouncedSearchChange={onDebouncedSearchChange}
          onOpenFilters={onOpenFilters}
        />

        {listHeaderExtra}

        {newLeadsAvailable ? (
          <Pressable
            onPress={() => {
              setNewLeadsAvailable(false);
              atTopRef.current = true;
              // stability-allow-scroll: user tapped the new-leads banner
              listRef.current?.scrollToOffset({ offset: 0, animated: true });
              void refetch();
            }}
            style={styles.newLeadsBanner}
            accessibilityRole="button"
          >
            <Text style={styles.newLeadsBannerText}>New leads available</Text>
          </Pressable>
        ) : null}

        {filterSheetOpen ? (
          <LeadFilterSheet
            visible
            filters={leadFilters}
            onClose={onCloseFilters}
            onApply={onApplyFilters}
            onClear={onClearFilters}
          />
        ) : null}

        {showInitialLoading ? (
          <View style={styles.loadingWrap}>
            <ListSkeleton rows={5} />
          </View>
        ) : visibleLeads.length === 0 ? (
          // Empty state outside FlatList — Android native-stack + ListEmptyComponent can blank.
          <View style={[styles.emptyWrap, { paddingBottom: listBottomPadding }]}>
            <EmptyState
              icon="people-outline"
              title={emptyTitle}
              message={emptyMessage}
              actionLabel={emptyActionLabel ?? "Create lead"}
              onAction={onEmptyAction}
            />
            <Pressable onPress={onRefresh} style={styles.refreshHint} accessibilityRole="button">
              <Text style={styles.refreshHintText}>
                {pull.refreshing ? "Refreshing" : "Tap to refresh"}
              </Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            style={styles.list}
            onScroll={(event) => {
              atTopRef.current = event.nativeEvent.contentOffset.y < 24;
            }}
            scrollEventThrottle={64}
            contentContainerStyle={[styles.listContent, { paddingBottom: listBottomPadding }]}
            data={visibleLeads}
            keyExtractor={leadKeyExtractor}
            renderItem={renderItem}
            onEndReached={onEndReached}
            refreshControl={
              <RefreshControl
                refreshing={pull.refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
              />
            }
            ListFooterComponent={
              isFetchingNextPage ? (
                <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.md }} />
              ) : null
            }
            {...FLAT_LIST_PERF}
            onEndReachedThreshold={0.4}
            removeClippedSubviews={
              Platform.OS === "android" ? false : FLAT_LIST_PERF.removeClippedSubviews
            }
          />
        )}

        <Pressable
          style={[styles.fab, { bottom: fabBottom }]}
          onPress={onCreateLead}
          accessibilityLabel="Create new lead"
          testID="create-lead-fab"
        >
          <Ionicons name="add" size={28} color="#fff" />
        </Pressable>
      </View>
    </ScreenScaffold>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      paddingHorizontal: spacing.md,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
    },
    headerTitle: { ...typography.heading, color: colors.text },
    headerSub: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
    chipsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      marginBottom: spacing.sm,
    },
    newLeadsBanner: {
      alignSelf: "flex-start",
      marginHorizontal: spacing.md,
      marginBottom: spacing.sm,
      borderRadius: radii.pill,
      backgroundColor: "#5b21b6",
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    newLeadsBannerText: {
      color: "#ffffff",
      fontSize: 12,
      fontWeight: "700",
    },
    chip: {
      borderRadius: radii.pill,
      minHeight: 48,
      paddingHorizontal: 14,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 8,
      backgroundColor: colors.card,
      borderWidth: 2,
      borderColor: colors.border,
      ...shadows.neuSm,
    },
    chipActive: { backgroundColor: colors.primary, borderColor: colors.border },
    chipText: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    chipTextActive: { color: "#fff" },
    list: { flex: 1 },
    listContent: { paddingHorizontal: spacing.md, paddingTop: 0 },
    emptyWrap: { flex: 1, justifyContent: "center", paddingHorizontal: spacing.md },
    refreshHint: { alignItems: "center", paddingVertical: spacing.sm },
    refreshHintText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
    loadingWrap: { flex: 1 },
    fab: {
      position: "absolute",
      right: spacing.md,
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 2,
      borderColor: colors.border,
      ...shadows.neu,
    },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
