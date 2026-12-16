import { ScreenScaffold } from "@/components/ScreenScaffold";
import { Card } from "@/components/ui/Card";
import { ErrorState } from "@/components/ui/ErrorState";
import { SkeletonBox } from "@/components/ui/Skeleton";
import { useIsAdmin, useIsAgent, useIsManager } from "@/hooks/use-role";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { apiGet, apiPost } from "@/lib/apiClient";
import { callingReportRefetchInterval } from "@/lib/callingReportLive";
import { dialPhoneNumber } from "@/lib/phoneActions";
import { queryClient } from "@/lib/queryClient";
import { workspaceTargetText } from "@/lib/workspaceTargets";
import type { MainTabParamList } from "@/navigation/types";
import { useNetwork } from "@/providers/network-provider";
import { useTheme } from "@/providers/theme-provider";
import { colors, spacing, typography } from "@/theme";
import { TAB_BAR_SCROLL_PADDING } from "@/theme/layout";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { useIsFocused } from "@react-navigation/native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { memo, useMemo } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

type BriefCallback = {
  id: string;
  source: "lead" | "calling";
  name: string;
  phone: string | null;
  at: string;
  leadId: string | null;
};

type MorningBrief = {
  greeting: string;
  name: string;
  date: string;
  trackingStatus: { on: boolean; label: "On" | "Off"; health: string | null };
  quoteOfDay: { text: string };
  target: {
    achievedLabel: string;
    amountLabel: string;
    dailyNeededLabel: string;
    daysRemaining: number;
    percent: number;
    unlocked: boolean;
    aboveTargetPercent: number;
  };
  teamTarget: {
    memberCount: number;
    targetLabel: string;
    achievedLabel: string;
    aboveTargetCount: number;
  } | null;
  callbacks: { overdue: BriefCallback[]; today: BriefCallback[]; count: number };
  leaderboard: {
    rank: number;
    previousRank: number | null;
    trend: string;
    nameAbove: string | null;
    neighborBelow: { name: string; rank: number } | null;
    gapToNextLabel: string;
  };
  callingData: {
    pending: number;
    calledToday: number;
    interestedToday: number;
    remaining: number;
  };
  leads: {
    hot: number;
    warm: number;
    cold: number;
    siteVisit: number;
    negotiation: number;
    urgent: number;
  };
  teamFeed: {
    items: { id: string; title: string; body: string; reactions: number }[];
    viewAll: { label: string; surface: "whatsapp" | "announcements" };
  };
  schedule: {
    items: {
      id: string;
      timeLabel: string;
      leadName: string;
      projectName: string | null;
      status: string;
      agentName: string | null;
    }[];
  };
  appraisal: {
    quarterLabel: string;
    sales: number;
    units: number;
    minSales: number | null;
    minUnits: number | null;
    hikePercent: number;
    eligible: boolean;
    hikeAmountLabel: string;
    mapped: boolean;
  };
};

type QueueItem = {
  leadId: string;
  name: string;
  phone: string | null;
  reasonLabel: string;
  status: string;
};

type WorkspaceSnap = {
  kpis: {
    unattended: number;
    overdueFollowUps: number;
    followUpsToday: number;
    callsLoggedToday: number;
    eligibleTalkSecondsToday: number;
  };
  queue: { items: QueueItem[]; total: number };
  targets: {
    pendingDaily?: string | null;
    dailyCalls?: {
      configured: boolean;
      actual: number | null;
      target: number | null;
    };
    monthlyCalls: {
      configured: boolean;
      percent: number | null;
      actual: number | null;
      target: number | null;
    };
    monthlyBookings?: { actualState?: string };
  };
};

type Props = { navigation: BottomTabNavigationProp<MainTabParamList, "HomeTab"> };

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const BlockSkeleton = memo(function BlockSkeleton() {
  return (
    <Card>
      <SkeletonBox height={16} width="40%" />
      <SkeletonBox height={28} width="70%" style={{ marginTop: spacing.sm }} />
      <SkeletonBox height={14} width="90%" style={{ marginTop: spacing.sm }} />
    </Card>
  );
});

const TargetCard = memo(function TargetCard({ brief }: { brief: MorningBrief }) {
  const { styles } = useScreenTheme();

  const width = Math.max(0, Math.min(100, brief.target.percent));
  return (
    <Card>
      <Text style={styles.kicker}>This month</Text>
      <Text style={styles.metric}>
        {brief.target.achievedLabel}
        <Text style={styles.metricMuted}> / {brief.target.amountLabel}</Text>
      </Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${width}%` }]} />
      </View>
      <Text style={styles.body}>
        {brief.target.unlocked ? "Unlocked" : "Locked"} · {brief.target.aboveTargetPercent}% above
        target
      </Text>
      <Text style={styles.body}>
        {brief.target.dailyNeededLabel} a day · {brief.target.daysRemaining} days left
      </Text>
    </Card>
  );
});

export function HomeScreen({ navigation }: Props) {
  const { colors, styles } = useScreenTheme();
  const focused = useIsFocused();

  const isAgent = useIsAgent();
  const isManager = useIsManager();
  const isAdmin = useIsAdmin();
  const { isOnline } = useNetwork();
  const brief = useQuery({
    queryKey: ["morning-brief"],
    queryFn: () => apiGet<MorningBrief>("/api/dashboard/morning-brief"),
    staleTime: 15_000,
    refetchInterval: callingReportRefetchInterval(focused),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
  const workspace = useQuery({
    queryKey: ["sales-workspace", "personal"],
    queryFn: () => apiGet<WorkspaceSnap>("/api/dashboard/workspace?scope=personal&pageSize=5"),
    enabled: isOnline,
    staleTime: 15_000,
    refetchInterval: callingReportRefetchInterval(focused),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
  const done = useMutation({
    mutationFn: (input: { source: "lead" | "calling"; id: string }) =>
      apiPost("/api/dashboard/morning-brief/callbacks/complete", input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["morning-brief"] });
    },
  });

  const data = brief.data;
  const loading = brief.isLoading && !data;
  const pull = usePullToRefresh("home", () => Promise.all([brief.refetch(), workspace.refetch()]));
  const minutes = Math.max(0, Math.floor((Date.now() - brief.dataUpdatedAt) / 60_000));

  if (brief.isError && !data) {
    return <ErrorState onRetry={() => void brief.refetch()} />;
  }

  const openLead = (leadId: string) =>
    navigation.navigate("LeadsTab", {
      screen: "LeadDetailScreen",
      params: { leadId },
    });
  const showWorkspaceTargets =
    isOnline && !workspace.isLoading && !workspace.isError && Boolean(workspace.data);

  return (
    <ScreenScaffold title="Home" subtitle="Today's work, then targets">
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingBottom: TAB_BAR_SCROLL_PADDING }]}
        refreshControl={
          <RefreshControl
            refreshing={pull.refreshing}
            onRefresh={() => void pull.onRefresh()}
            tintColor={colors.primary}
          />
        }
      >
        {!isOnline && data && brief.dataUpdatedAt > 0 ? (
          <Text style={styles.offline}>Showing data from {minutes} minutes ago — offline</Text>
        ) : null}

        {workspace.data?.queue.items[0] ? (
          <Card>
            <Text style={styles.kicker}>Next</Text>
            <Text style={styles.metric}>{workspace.data.queue.items[0].name}</Text>
            <Text style={styles.body}>
              {workspace.data.queue.items[0].reasonLabel} · {workspace.data.queue.items[0].status}
            </Text>
            {workspace.data.queue.items[0].phone ? (
              <Pressable
                style={styles.callBtn}
                onPress={() => void dialPhoneNumber(workspace.data!.queue.items[0].phone!)}
              >
                <Text style={styles.actionText}>Call</Text>
              </Pressable>
            ) : null}
          </Card>
        ) : null}

        {loading ? (
          <BlockSkeleton />
        ) : (
          <View>
            <Text style={styles.greeting} testID="home-greeting">
              {data?.greeting}, {data?.name}
            </Text>
            <Text style={styles.sub}>
              {data?.date}
              {data ? ` · Tracking ${data.trackingStatus.label}` : ""}
              {data?.trackingStatus.health ? ` · ${data.trackingStatus.health}` : ""}
            </Text>
          </View>
        )}

        <Card>
          <Text style={styles.kicker}>Today's queue</Text>
          {!isOnline ? (
            <Text style={styles.body}>
              The queue needs a connection. Nothing was saved offline.
            </Text>
          ) : workspace.isLoading ? (
            <SkeletonBox height={64} style={{ marginTop: spacing.sm }} />
          ) : workspace.isError ? (
            <View>
              <Text style={styles.body}>The queue could not be loaded.</Text>
              <Pressable onPress={() => void workspace.refetch()}>
                <Text style={styles.link}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {workspace.data?.queue.items.length === 0 ? (
                <Text style={styles.body}>Nothing needs attention right now.</Text>
              ) : (
                <>
                  <Text style={styles.body}>
                    {workspace.data?.kpis.unattended ?? 0} unattended ·{" "}
                    {workspace.data?.kpis.overdueFollowUps ?? 0} overdue ·{" "}
                    {workspace.data?.kpis.followUpsToday ?? 0} due today ·{" "}
                    {workspace.data?.kpis.callsLoggedToday ?? 0} calls logged
                  </Text>
                  {(workspace.data?.queue.items ?? []).map((item) => (
                    <View key={item.leadId} style={styles.queueRow}>
                      <Pressable onPress={() => openLead(item.leadId)}>
                        <Text style={styles.link}>{item.name}</Text>
                        <Text style={styles.body}>
                          {item.reasonLabel} · {item.status}
                        </Text>
                      </Pressable>
                      {item.phone ? (
                        <Pressable
                          style={styles.callBtn}
                          onPress={() => void dialPhoneNumber(item.phone!)}
                        >
                          <Text style={styles.actionText}>Call</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ))}
                </>
              )}
            </>
          )}
        </Card>

        <Card>
          <Text style={styles.kicker}>Callbacks{data ? ` · ${data.callbacks.count}` : ""}</Text>
          {loading ? (
            <SkeletonBox height={64} style={{ marginTop: spacing.sm }} />
          ) : data && data.callbacks.count === 0 ? (
            <Text style={styles.body}>No callbacks due today.</Text>
          ) : (
            <>
              <CallbackGroup
                title="Overdue"
                items={data?.callbacks.overdue ?? []}
                busyId={done.isPending ? (done.variables?.id ?? null) : null}
                onDone={(item) => done.mutate({ source: item.source, id: item.id })}
                onOpenLead={(leadId) =>
                  navigation.navigate("LeadsTab", {
                    screen: "LeadDetailScreen",
                    params: { leadId },
                  })
                }
              />
              <CallbackGroup
                title="Today"
                items={data?.callbacks.today ?? []}
                busyId={done.isPending ? (done.variables?.id ?? null) : null}
                onDone={(item) => done.mutate({ source: item.source, id: item.id })}
                onOpenLead={(leadId) =>
                  navigation.navigate("LeadsTab", {
                    screen: "LeadDetailScreen",
                    params: { leadId },
                  })
                }
              />
            </>
          )}
        </Card>

        {!loading && data ? (
          <Pressable onPress={() => navigation.navigate("VisitsTab")}>
            <Card>
              <Text style={styles.kicker}>Today&apos;s visits</Text>
              {data.schedule.items.length === 0 ? (
                <Text style={styles.body}>No visits scheduled today.</Text>
              ) : (
                data.schedule.items.map((visit) => (
                  <Text key={visit.id} style={styles.body}>
                    {visit.timeLabel} · {visit.leadName}
                    {visit.projectName ? ` · ${visit.projectName}` : ""} · {visit.status}
                    {visit.agentName ? ` · ${visit.agentName}` : ""}
                  </Text>
                ))
              )}
              <Text style={styles.link}>Open today&apos;s visits</Text>
            </Card>
          </Pressable>
        ) : null}

        <Card>
          <Text style={styles.kicker}>Calling data</Text>
          {loading || !data ? (
            <SkeletonBox height={20} style={{ marginTop: spacing.sm }} />
          ) : (
            <Text style={styles.body}>
              {data.callingData.pending} pending · {data.callingData.calledToday} called today ·{" "}
              {data.callingData.interestedToday} interested today · {data.callingData.remaining}{" "}
              remaining
            </Text>
          )}
        </Card>

        {showWorkspaceTargets ? (
          <Card>
            <Text style={styles.kicker}>Targets</Text>
            <Text testID="workspace-targets" style={styles.body}>
              {workspaceTargetText(workspace.data?.targets)}
            </Text>
          </Card>
        ) : null}

        {loading ? <BlockSkeleton /> : data ? <TargetCard brief={data} /> : null}

        {data?.teamTarget ? (
          <Card>
            <Text style={styles.kicker}>Team target</Text>
            <Text style={styles.metric}>
              {data.teamTarget.achievedLabel}
              <Text style={styles.metricMuted}> / {data.teamTarget.targetLabel}</Text>
            </Text>
            <Text style={styles.body}>
              {data.teamTarget.aboveTargetCount} of {data.teamTarget.memberCount} above target
            </Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.kicker}>Leaderboard</Text>
          {loading || !data ? (
            <SkeletonBox height={48} style={{ marginTop: spacing.sm }} />
          ) : (
            <>
              <Text style={styles.metric}>#{data.leaderboard.rank}</Text>
              <Text style={styles.body}>
                Yesterday #{data.leaderboard.previousRank ?? "—"} · {data.leaderboard.trend}
              </Text>
              <Text style={styles.body}>
                {data.leaderboard.nameAbove
                  ? `${data.leaderboard.gapToNextLabel} behind ${data.leaderboard.nameAbove}`
                  : "You are at the top of this board"}
              </Text>
              {data.leaderboard.neighborBelow ? (
                <Text style={styles.body}>
                  Next behind you: {data.leaderboard.neighborBelow.name} #
                  {data.leaderboard.neighborBelow.rank}
                </Text>
              ) : null}
            </>
          )}
        </Card>

        <Card>
          <Text style={styles.kicker}>Leads</Text>
          {loading || !data ? (
            <SkeletonBox height={20} style={{ marginTop: spacing.sm }} />
          ) : (
            <Text style={styles.body}>
              {data.leads.hot} hot · {data.leads.warm} warm · {data.leads.cold} cold ·{" "}
              {data.leads.siteVisit} site visit · {data.leads.negotiation} negotiation ·{" "}
              {data.leads.urgent} urgent
            </Text>
          )}
        </Card>

        <Card>
          <Text style={styles.kicker}>Team feed</Text>
          {loading || !data ? (
            <SkeletonBox height={48} style={{ marginTop: spacing.sm }} />
          ) : data.teamFeed.items.length === 0 ? (
            <Text style={styles.body}>Nothing new from the team yet.</Text>
          ) : (
            data.teamFeed.items.map((item) => (
              <View key={item.id} style={styles.feedItem}>
                <Text style={styles.feedTitle}>{item.title}</Text>
                <Text style={styles.body}>{item.body}</Text>
                <Text style={styles.meta}>{item.reactions} reactions</Text>
              </View>
            ))
          )}
          <Pressable
            onPress={() => {
              if (isAdmin) navigation.navigate("ProfileTab");
              else if (isManager) navigation.navigate("TeamTab");
              else navigation.navigate("LeaderboardTab");
            }}
          >
            <Text style={styles.link}>{data?.teamFeed.viewAll.label ?? "View full team chat"}</Text>
          </Pressable>
        </Card>

        <Card>
          {loading ? (
            <SkeletonBox height={48} />
          ) : (
            <Text style={styles.quote}>“{data?.quoteOfDay.text}”</Text>
          )}
        </Card>

        <Card>
          <Text style={styles.kicker}>Appraisal</Text>
          {loading || !data ? (
            <SkeletonBox height={20} style={{ marginTop: spacing.sm }} />
          ) : (
            <Text style={styles.body}>
              {data.appraisal.quarterLabel}: {data.appraisal.sales} sales / {data.appraisal.units}{" "}
              units
              {data.appraisal.minSales != null
                ? ` (need ${data.appraisal.minSales} / ${data.appraisal.minUnits})`
                : ""}
              . {Math.round(data.appraisal.hikePercent * 100)}% hike{" "}
              {data.appraisal.eligible ? `ready · ${data.appraisal.hikeAmountLabel}` : "not yet"}.
              {data.appraisal.mapped ? "" : " Designation is not on the appraisal sheet."} A booking
              is not an appraisal sale, and approval does not change salary.
            </Text>
          )}
        </Card>

        <View style={styles.actions}>
          <Action
            label="Start calling"
            onPress={() => navigation.navigate(isAgent ? "CallingTab" : "DialPadTab")}
          />
          <Action
            label="Add lead"
            onPress={() => navigation.navigate("LeadsTab", { screen: "LeadCreateScreen" })}
          />
          <Action label="Reports" onPress={() => navigation.navigate("ProfileTab")} />
          <Action
            label={isAdmin ? "WhatsApp" : isManager ? "Team" : "Announcements"}
            onPress={() => {
              if (isAdmin) navigation.navigate("ProfileTab");
              else if (isManager) navigation.navigate("TeamTab");
              else navigation.navigate("LeaderboardTab");
            }}
          />
          {isAgent ? (
            <Action label="Request data" onPress={() => navigation.navigate("CallingTab")} />
          ) : null}
          <Action label="Leaderboard" onPress={() => navigation.navigate("LeaderboardTab")} />
        </View>
      </ScrollView>
    </ScreenScaffold>
  );
}

function CallbackGroup({
  title,
  items,
  busyId,
  onDone,
  onOpenLead,
}: {
  title: string;
  items: BriefCallback[];
  busyId: string | null;
  onDone: (item: BriefCallback) => void;
  onOpenLead: (leadId: string) => void;
}) {
  const { styles } = useScreenTheme();

  // stability-allow-null: empty subsection, the home screen still renders
  if (items.length === 0) return null;
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{title}</Text>
      {items.map((item) => (
        <View key={`${item.source}:${item.id}`} style={styles.row}>
          <Pressable
            style={styles.rowText}
            onPress={() => {
              if (item.leadId) onOpenLead(item.leadId);
            }}
          >
            <Text style={styles.feedTitle}>{item.name}</Text>
            <Text style={styles.meta}>{formatWhen(item.at)}</Text>
          </Pressable>
          {item.phone ? (
            <Pressable onPress={() => void dialPhoneNumber(item.phone!)}>
              <Text style={styles.link}>Call</Text>
            </Pressable>
          ) : null}
          <Pressable disabled={busyId === item.id} onPress={() => onDone(item)}>
            <Text style={styles.link}>Done</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  const { styles } = useScreenTheme();

  return (
    <Pressable style={styles.action} onPress={onPress}>
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.md, gap: spacing.md },
    greeting: { ...typography.h2, color: colors.text },
    sub: { color: colors.textMuted, marginTop: 4 },
    offline: {
      backgroundColor: "#fef3c7",
      color: "#78350f",
      fontWeight: "700",
      padding: spacing.sm,
      borderRadius: 8,
    },
    kicker: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    metric: { color: colors.text, fontSize: 22, fontWeight: "800", marginTop: spacing.xs },
    metricMuted: { color: colors.textMuted, fontSize: 16, fontWeight: "600" },
    body: { color: colors.text, marginTop: 4, lineHeight: 20 },
    quote: { color: colors.text, fontSize: 16, lineHeight: 22 },
    track: {
      height: 8,
      borderRadius: 99,
      backgroundColor: "#e5e5e5",
      marginTop: spacing.sm,
      overflow: "hidden",
    },
    fill: { height: 8, backgroundColor: colors.primary },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
    action: {
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingHorizontal: spacing.md,
      minHeight: 48,
      alignItems: "center",
      justifyContent: "center",
    },
    callBtn: {
      backgroundColor: colors.primary,
      borderRadius: 12,
      minHeight: 48,
      minWidth: 72,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.sm,
    },
    actionText: { color: colors.onPrimary, fontWeight: "700" },
    group: { marginTop: spacing.sm },
    groupTitle: { color: colors.text, fontWeight: "700" },
    row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.sm },
    queueRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
      marginTop: spacing.sm,
    },
    rowText: { flex: 1 },
    feedItem: { marginTop: spacing.sm },
    feedTitle: { color: colors.text, fontWeight: "700" },
    meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
    link: { color: colors.primary, fontWeight: "700", marginTop: spacing.sm },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
