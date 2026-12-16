import { TaskDetailSheet, isTaskOverdue } from "@/components/TaskDetailSheet";
import { ErrorState } from "@/components/ui/ErrorState";
import { ListSkeleton } from "@/components/ui/Skeleton";
import { type Task, useMyOpenTasks } from "@/hooks/use-tasks";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useRefreshOnFocus } from "@/hooks/useRefreshOnFocus";
import { FLAT_LIST_PERF } from "@/lib/flatList";
import type { LeadsStackParamList, MainTabParamList } from "@/navigation/types";
import { useTheme } from "@/providers/theme-provider";
import { colors, spacing, typography } from "@/theme";
import { TAB_BAR_HEIGHT } from "@/theme/layout";
import { screenStyles } from "@/theme/screen";
import { Ionicons } from "@expo/vector-icons";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { CommonActions, type CompositeScreenProps } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { memo, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, "TasksTab">,
  NativeStackScreenProps<LeadsStackParamList>
>;

const TaskListRow = memo(function TaskListRow({
  task,
  onPress,
}: {
  task: Task;
  onPress: () => void;
}) {
  const { colors, styles } = useScreenTheme();

  const overdue = isTaskOverdue(task);

  return (
    <Pressable
      style={[
        screenStyles.listRow,
        { backgroundColor: colors.card, borderColor: colors.border },
        overdue && styles.rowOverdue,
      ]}
      onPress={onPress}
    >
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, overdue && styles.overdueText]}>{task.title}</Text>
        <Text style={[styles.rowMeta, overdue && styles.overdueText]}>
          {task.taskType.replace(/_/g, " ")} · {task.priority}
          {task.dueAt
            ? ` · ${overdue ? "Overdue · " : ""}${new Date(task.dueAt).toLocaleDateString("en-IN")}`
            : ""}
        </Text>
        {task.lead ? (
          <Text style={styles.rowLead}>
            {task.lead.firstName} {task.lead.lastName}
          </Text>
        ) : null}
      </View>
      <Ionicons
        name="chevron-forward"
        size={18}
        color={overdue ? colors.danger : colors.textMuted}
      />
    </Pressable>
  );
});

export function TasksScreen({ navigation }: Props) {
  const { colors, styles } = useScreenTheme();

  const insets = useSafeAreaInsets();
  const { data, isLoading, isError, error, refetch } = useMyOpenTasks();
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  useRefreshOnFocus(refetch);
  const pull = usePullToRefresh("tasks", () => refetch());

  const tasks = data?.items ?? [];
  const openCount = data?.total ?? tasks.length;
  const [bucket, setBucket] = useState<"overdue" | "today" | "later">("overdue");
  const grouped = useMemo(() => {
    const groups = { overdue: [] as Task[], today: [] as Task[], later: [] as Task[] };
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    for (const task of tasks) {
      if (isTaskOverdue(task)) {
        groups.overdue.push(task);
        continue;
      }
      if (!task.dueAt) {
        groups.later.push(task);
        continue;
      }
      const due = new Date(task.dueAt);
      if (due >= start && due < end) groups.today.push(task);
      else if (due < start) groups.overdue.push(task);
      else groups.later.push(task);
    }
    return groups;
  }, [tasks]);
  const visible = grouped[bucket];

  if (isLoading && !data) {
    return (
      <View style={[styles.container, { paddingBottom: TAB_BAR_HEIGHT + insets.bottom }]}>
        <View style={styles.header}>
          <Text style={styles.headerTitle} testID="tasks-screen-title">
            My tasks
          </Text>
        </View>
        <ListSkeleton rows={5} />
      </View>
    );
  }

  if (isError && !data) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : undefined}
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <View style={[styles.container, { paddingBottom: TAB_BAR_HEIGHT + insets.bottom }]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} testID="tasks-screen-title">
          My tasks
        </Text>
        <Text style={styles.headerSubtitle}>{openCount} open · overdue, today, later</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
        {(
          [
            ["overdue", "Overdue"],
            ["today", "Today"],
            ["later", "Later"],
          ] as const
        ).map(([key, label]) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: bucket === key }}
            onPress={() => setBucket(key)}
            style={{
              minHeight: 44,
              justifyContent: "center",
              borderRadius: 999,
              paddingHorizontal: 14,
              backgroundColor: bucket === key ? colors.primary : colors.card,
            }}
          >
            <Text style={{ color: bucket === key ? "#fff" : colors.text, fontWeight: "700" }}>
              {label} {grouped[key].length}
            </Text>
          </Pressable>
        ))}
      </View>

      {tasks.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="checkmark-done-outline" size={48} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>All caught up</Text>
          <Text style={styles.emptyText}>No open tasks assigned to you.</Text>
        </View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={<Text style={styles.emptyText}>Nothing in this group.</Text>}
          {...FLAT_LIST_PERF}
          renderItem={({ item }) => (
            <TaskListRow task={item} onPress={() => setSelectedTaskId(item.id)} />
          )}
          contentContainerStyle={styles.list}
          refreshing={pull.refreshing}
          onRefresh={() => void pull.onRefresh()}
        />
      )}

      <TaskDetailSheet
        taskId={selectedTaskId}
        visible={Boolean(selectedTaskId)}
        onClose={() => setSelectedTaskId(null)}
        onViewLead={(leadId) => {
          setSelectedTaskId(null);
          // Reset Leads stack onto Lead Detail so we don't land on the New/list screen.
          navigation.dispatch(
            CommonActions.navigate({
              name: "LeadsTab",
              params: {
                screen: "LeadDetailScreen",
                params: { leadId, initialTab: "tasks" },
                initial: false,
              },
            }),
          );
        }}
      />
    </View>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: spacing.md,
      borderBottomWidth: 2,
      borderBottomColor: colors.border,
      backgroundColor: colors.sticky,
    },
    headerTitle: { ...typography.heading, color: colors.text, fontSize: 22 },
    headerSubtitle: { color: colors.textMuted, fontSize: 13, marginTop: 4, fontWeight: "600" },
    list: { padding: spacing.md, gap: spacing.sm },
    rowOverdue: {
      borderColor: colors.danger,
      backgroundColor: "rgba(255, 107, 107, 0.12)",
    },
    rowBody: { flex: 1 },
    rowTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
    rowMeta: {
      color: colors.textMuted,
      fontSize: 12,
      marginTop: 4,
      textTransform: "capitalize",
    },
    rowLead: { color: colors.primary, fontSize: 12, marginTop: 4, fontWeight: "600" },
    overdueText: { color: colors.danger },
    empty: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: spacing.xl,
      gap: spacing.sm,
    },
    emptyTitle: { color: colors.text, fontSize: 18, fontWeight: "800", textTransform: "uppercase" },
    emptyText: { color: colors.textMuted, fontSize: 14, textAlign: "center" },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
