import { useUsers } from "@/hooks/use-users";
import { apiGet } from "@/lib/apiClient";
import { callingReportRefetchInterval } from "@/lib/callingReportLive";
import { useCustomerCallSyncStatus } from "@/lib/customerCallSync";
import { requestCustomerCallSync } from "@/lib/customerCallSyncScheduler";
import { formatDuration } from "@/lib/dates";
import { useAuth } from "@/providers/auth-provider";
import { useTheme } from "@/providers/theme-provider";
import { spacing } from "@/theme";
import { callCountAvailability, callCountLabel } from "@propninja/types/call-sync";
import {
  getIstMonthBounds,
  getIstWeekBounds,
  istDateKeyBounds,
  todayRangeIst,
} from "@propninja/types/ist";
import { useIsFocused } from "@react-navigation/native";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

type BucketName = "combined" | "data" | "lead";
type Period = "today" | "week" | "month" | "custom";
type Scope = "mine" | "team" | "employee";

type Bucket = {
  incomingAnswered: number;
  incomingMissed: number;
  incomingTotal: number;
  outgoingAnswered: number;
  outgoingNotConnected: number;
  outgoingTotal: number;
  totalTalkTimeSeconds: number;
  avgTalkTimeSeconds: number;
  totalCalls: number;
  siteVisitsBooked: number;
  siteVisitsConducted: number;
};

type ReportRow = {
  userId: string;
  userName: string;
  totalCalls: number;
  totalTalkTimeSeconds: number;
  siteVisitsBooked: number;
  siteVisitsConducted: number;
  lastSuccessfulCallSyncAt?: string | null;
};

type CallingReport = {
  items: ReportRow[];
  totals: Bucket & { ambiguousCalls?: number; ambiguousTalkTimeSeconds?: number };
  snapshot?: {
    combined: Bucket;
    data: Bucket;
    lead: Bucket;
    ambiguousCalls: number;
    ambiguousTalkTimeSeconds: number;
  };
  reportGeneratedAt?: string;
};

type TargetMetric = {
  configured: boolean;
  target: number | null;
};

type CurrentTargets = {
  metrics?: Record<string, TargetMetric>;
};

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function periodRange(period: Period, fromKey: string, toKey: string) {
  if (period === "today") return todayRangeIst();
  if (period === "week") {
    const bounds = getIstWeekBounds();
    return { dateFrom: bounds.start.toISOString(), dateTo: bounds.end.toISOString() };
  }
  if (period === "month") {
    const bounds = getIstMonthBounds();
    return { dateFrom: bounds.start.toISOString(), dateTo: bounds.end.toISOString() };
  }
  if (!DATE_KEY.test(fromKey) || !DATE_KEY.test(toKey) || fromKey > toKey) return null;
  const from = istDateKeyBounds(fromKey);
  const to = istDateKeyBounds(toKey);
  return { dateFrom: from.start.toISOString(), dateTo: to.end.toISOString() };
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primary : colors.card,
        marginRight: 6,
        marginBottom: 6,
      }}
    >
      <Text style={{ color: selected ? "#fff" : colors.text, fontSize: 12, fontWeight: "600" }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ width: "50%", paddingVertical: 6, paddingRight: 8 }}>
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: "700" }}>{value}</Text>
      <Text style={{ color: colors.textMuted, fontSize: 12 }}>{label}</Text>
    </View>
  );
}

export function CallingReportPanel() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const role = user?.role ?? "agent";
  const isEmployee = role === "agent";
  const [period, setPeriod] = useState<Period>("today");
  const [bucket, setBucket] = useState<BucketName>("combined");
  const [scope, setScope] = useState<Scope>(isEmployee ? "mine" : "team");
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [fromKey, setFromKey] = useState("");
  const [toKey, setToKey] = useState("");
  const focused = useIsFocused();
  const handset = useCustomerCallSyncStatus();
  const range = periodRange(period, fromKey, toKey);
  const userId = scope === "mine" ? user?.id : scope === "employee" ? employeeId : null;

  const report = useQuery({
    queryKey: ["calling-report-workspace", range?.dateFrom, range?.dateTo, userId, bucket],
    enabled: Boolean(range) && (scope !== "employee" || Boolean(employeeId)),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    refetchInterval: callingReportRefetchInterval(focused),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    queryFn: () => {
      const params = new URLSearchParams({
        group_by: "user",
        page: "1",
        page_size: "100",
        date_from: range!.dateFrom,
        date_to: range!.dateTo,
        call_bucket: bucket,
      });
      if (userId) params.set("user_id", userId);
      return apiGet<CallingReport>(`/api/reports/calls?${params}`);
    },
  });

  const directory = useUsers({ status: "active" }, { enabled: !isEmployee });
  const people = useMemo(() => report.data?.items ?? [], [report.data?.items]);
  const directoryPeople = directory.data?.items ?? [];
  const selectedPeople =
    scope === "team" ? people.map((person) => person.userId) : userId ? [userId] : [];

  const targets = useQuery({
    queryKey: ["calling-report-targets", selectedPeople.join(",")],
    enabled: selectedPeople.length > 0 && selectedPeople.length <= 20,
    queryFn: async () => {
      const rows = await Promise.all(
        selectedPeople.map(async (id) => {
          try {
            const current = await apiGet<CurrentTargets>(
              `/api/agent-targets/current?userId=${encodeURIComponent(id)}`,
            );
            return { id, current };
          } catch {
            return { id, current: null };
          }
        }),
      );
      return rows;
    },
  });

  const view = report.data?.snapshot?.[bucket] ?? report.data?.totals;
  const singleEmployee = report.data?.items.length === 1 ? report.data.items[0] : undefined;
  const teamAwaitingSync =
    scope === "team" &&
    (report.data?.items.length ?? 0) > 0 &&
    (report.data?.items ?? []).every((person) => !person.lastSuccessfulCallSyncAt);
  const viewAvailability = callCountAvailability({
    totalCalls: view?.totalCalls ?? 0,
    loaded: Boolean(report.data && view),
    lastSuccessfulSyncAt:
      scope === "team"
        ? teamAwaitingSync
          ? null
          : undefined
        : (singleEmployee?.lastSuccessfulCallSyncAt ?? null),
  });
  const showFigures = viewAvailability === "counted" || viewAvailability === "zero";
  const figure = (value: number) => (showFigures ? String(value) : "—");
  const talkFigure = (seconds: number) => (showFigures ? formatDuration(seconds) : "—");
  const updatedLabel = report.dataUpdatedAt
    ? new Date(report.dataUpdatedAt).toLocaleString()
    : "Not loaded yet";
  const ambiguous =
    report.data?.snapshot?.ambiguousCalls ?? report.data?.totals.ambiguousCalls ?? 0;
  const ambiguousTalk =
    report.data?.snapshot?.ambiguousTalkTimeSeconds ??
    report.data?.totals.ambiguousTalkTimeSeconds ??
    0;
  const showUnresolved = role === "admin" || role === "manager";

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.text }]}>Calling report</Text>
      <Text style={{ color: colors.textMuted, fontSize: 12 }}>
        Report updated: {report.isFetching && report.data ? "Refreshing…" : updatedLabel}
      </Text>
      {scope === "mine" ? (
        <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm }}>
          {handset.confirmedAt
            ? `This phone synced ${new Date(handset.confirmedAt).toLocaleString()}`
            : "This phone has no confirmed handset sync"}
          {` · Pending on this phone: ${handset.pending}`}
          {handset.failure ? ` · ${handset.failure}` : ""}
        </Text>
      ) : (
        <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm }}>
          Pending handset calls stay on that employee's phone until the server confirms them.
        </Text>
      )}
      <Pressable
        onPress={() => {
          if (scope === "mine") void requestCustomerCallSync("manual");
          void report.refetch();
        }}
        style={{
          alignSelf: "flex-start",
          marginBottom: spacing.sm,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <Text style={{ color: colors.text, fontSize: 12, fontWeight: "700" }}>Manual refresh</Text>
      </Pressable>
      <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm }}>
        {role === "admin"
          ? "Organization-wide. Customer numbers stay off this screen."
          : isEmployee
            ? "Your own calls. Customer numbers stay off this screen."
            : "Your authorized team. Customer numbers stay off this screen."}
      </Text>

      {isEmployee ? null : (
        <View style={styles.row}>
          <Chip
            label="My performance"
            selected={scope === "mine"}
            onPress={() => setScope("mine")}
          />
          <Chip
            label={role === "admin" ? "Organization" : "My team"}
            selected={scope === "team"}
            onPress={() => setScope("team")}
          />
          <Chip
            label="One employee"
            selected={scope === "employee"}
            onPress={() => setScope("employee")}
          />
        </View>
      )}

      {scope === "employee" ? (
        <View style={styles.row}>
          {directoryPeople.map((person) => (
            <Chip
              key={person.id}
              label={person.name}
              selected={employeeId === person.id}
              onPress={() => setEmployeeId(person.id)}
            />
          ))}
        </View>
      ) : null}

      <View style={styles.row}>
        <Chip
          label="Combined"
          selected={bucket === "combined"}
          onPress={() => setBucket("combined")}
        />
        <Chip label="Data calling" selected={bucket === "data"} onPress={() => setBucket("data")} />
        <Chip label="Lead calling" selected={bucket === "lead"} onPress={() => setBucket("lead")} />
      </View>
      <View style={styles.row}>
        <Chip label="Today" selected={period === "today"} onPress={() => setPeriod("today")} />
        <Chip label="This week" selected={period === "week"} onPress={() => setPeriod("week")} />
        <Chip label="This month" selected={period === "month"} onPress={() => setPeriod("month")} />
        <Chip label="Custom" selected={period === "custom"} onPress={() => setPeriod("custom")} />
      </View>
      {period === "custom" ? (
        <View style={styles.row}>
          <TextInput
            value={fromKey}
            onChangeText={setFromKey}
            placeholder="From YYYY-MM-DD"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
          />
          <TextInput
            value={toKey}
            onChangeText={setToKey}
            placeholder="To YYYY-MM-DD"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
          />
        </View>
      ) : null}

      {report.isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.md }} />
      ) : report.isError ? (
        <Text style={{ color: colors.danger, marginVertical: spacing.sm }}>
          The calling report could not be loaded.
        </Text>
      ) : view ? (
        <View style={styles.metrics}>
          <Metric label="Total calls" value={callCountLabel(viewAvailability, view.totalCalls)} />
          <Metric label="Total talk" value={talkFigure(view.totalTalkTimeSeconds)} />
          <Metric label="Average talk" value={talkFigure(view.avgTalkTimeSeconds)} />
          <Metric label="Outgoing" value={figure(view.outgoingTotal)} />
          <Metric label="Outgoing answered" value={figure(view.outgoingAnswered)} />
          <Metric label="Not connected" value={figure(view.outgoingNotConnected)} />
          <Metric label="Incoming" value={figure(view.incomingTotal)} />
          <Metric label="Incoming answered" value={figure(view.incomingAnswered)} />
          <Metric label="Incoming missed" value={figure(view.incomingMissed)} />
          <Metric label="Visits booked" value={figure(view.siteVisitsBooked)} />
          <Metric label="Visits conducted" value={figure(view.siteVisitsConducted)} />
        </View>
      ) : (
        <Text style={{ color: colors.textMuted }}>Choose a valid date range.</Text>
      )}

      {showUnresolved && ambiguous > 0 ? (
        <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: spacing.sm }}>
          Unresolved attribution: {ambiguous} call{ambiguous === 1 ? "" : "s"} (
          {formatDuration(ambiguousTalk)}) match both a lead and a Data Centre contact. They are
          excluded from Data, Lead, and Combined.
        </Text>
      ) : null}

      {scope === "team" && people.length > 0 ? (
        <View style={{ marginTop: spacing.sm }}>
          <Text style={[styles.section, { color: colors.text }]}>Employees</Text>
          {people.map((person) => (
            <Text key={person.userId} style={{ color: colors.text, fontSize: 13, marginBottom: 4 }}>
              {person.userName}:{" "}
              {callCountLabel(
                callCountAvailability({
                  totalCalls: person.totalCalls,
                  loaded: true,
                  lastSuccessfulSyncAt: person.lastSuccessfulCallSyncAt ?? null,
                }),
                person.totalCalls,
              )}{" "}
              calls
              {person.lastSuccessfulCallSyncAt
                ? ` · synced ${new Date(person.lastSuccessfulCallSyncAt).toLocaleString()}`
                : " · handset not synchronized"}
              , {formatDuration(person.totalTalkTimeSeconds)} talk, {person.siteVisitsBooked}{" "}
              booked, {person.siteVisitsConducted} conducted
            </Text>
          ))}
        </View>
      ) : null}

      <View style={{ marginTop: spacing.sm }}>
        <Text style={[styles.section, { color: colors.text }]}>Targets and achievement</Text>
        {(targets.data ?? []).map((row) => {
          const name = people.find((person) => person.userId === row.id)?.userName ?? "Employee";
          const dailyCalls = row.current?.metrics?.dailyCalls;
          const monthlyCalls = row.current?.metrics?.monthlyCalls;
          const visits =
            period === "today"
              ? row.current?.metrics?.dailyVisits
              : row.current?.metrics?.monthlyVisits;
          const talk = row.current?.metrics?.dailyTalkMinutes;
          const achievement = people.find((person) => person.userId === row.id);
          return (
            <Text key={row.id} style={{ color: colors.text, fontSize: 13, marginBottom: 4 }}>
              {name}: calls {achievement?.totalCalls ?? 0}
              {period === "today" && dailyCalls?.configured
                ? ` / daily target ${dailyCalls.target ?? 0}`
                : ""}
              {period !== "today" && monthlyCalls?.configured
                ? ` / monthly target ${monthlyCalls.target ?? 0}`
                : ""}
              {talk?.configured && period === "today"
                ? `, talk target ${talk.target ?? 0} min`
                : ""}
              {visits?.configured ? `, visit target ${visits.target ?? 0}` : ""}
            </Text>
          );
        })}
        {targets.isLoading ? (
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>Loading targets…</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  title: { fontSize: 18, fontWeight: "700", marginBottom: 4 },
  section: { fontSize: 14, fontWeight: "700", marginBottom: 4 },
  row: { flexDirection: "row", flexWrap: "wrap" },
  metrics: { flexDirection: "row", flexWrap: "wrap" },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginRight: 6,
    marginBottom: 6,
    fontSize: 13,
  },
});
