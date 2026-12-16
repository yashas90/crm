import { ErrorState } from "@/components/ui/ErrorState";
import {
  type SalesBookingRow,
  useCancelSalesBooking,
  useSalesBookingReport,
  useSalesBookingsList,
} from "@/hooks/use-projects";
import { useIsAdmin, useIsManager } from "@/hooks/use-role";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useRefreshOnFocus } from "@/hooks/useRefreshOnFocus";
import { FLAT_LIST_PERF } from "@/lib/flatList";
import type { ProfileStackParamList } from "@/navigation/types";
import { useTheme } from "@/providers/theme-provider";
import { colors, radii, spacing, typography } from "@/theme";
import { TAB_BAR_SCROLL_PADDING } from "@/theme/layout";
import { formatINR } from "@propninja/types/money";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { memo, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = NativeStackScreenProps<ProfileStackParamList, "BookingsScreen">;

function formatPrice(value: number) {
  return formatINR(value);
}

function monthKey() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

export function BookingsScreen(_props: Props) {
  const { colors, styles } = useScreenTheme();

  const isAdmin = useIsAdmin();
  const isManager = useIsManager();
  const scope = isAdmin ? "all" : isManager ? "team" : "mine";
  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const month = useMemo(() => monthKey(), []);

  const { data, isLoading, isError, refetch } = useSalesBookingsList({
    page: 1,
    scope,
    search: search.trim() || undefined,
  });
  const report = useSalesBookingReport(month, scope);
  const cancel = useCancelSalesBooking();

  useRefreshOnFocus(refetch);
  const pull = usePullToRefresh("bookings", () => refetch());

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (isError) {
    return <ErrorState message="Could not load bookings" onRetry={() => void refetch()} />;
  }

  const items = data?.items ?? [];

  return (
    <FlatList
      style={styles.container}
      data={items}
      keyExtractor={(item) => item.id}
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
        <View style={styles.searchWrap}>
          <Text style={styles.notice}>
            {report.data?.attribution === "unavailable"
              ? "Historical booking attribution is unavailable for this month."
              : `Confirmed ${report.data?.confirmed ?? 0} · Cancelled ${report.data?.cancelled ?? 0}`}
          </Text>
          <Text style={styles.notice}>
            Sales owner is the lead assignee at booking. Sale value is not company revenue.
            {scope === "all"
              ? " All bookings."
              : scope === "team"
                ? " Team bookings."
                : " My bookings."}
          </Text>
          <TextInput
            style={styles.search}
            placeholder="Search bookings…"
            placeholderTextColor={colors.textMuted}
            value={search}
            onChangeText={setSearch}
          />
        </View>
      }
      ListEmptyComponent={<Text style={styles.empty}>No bookings this month.</Text>}
      renderItem={({ item }) => (
        <BookingRow
          item={item}
          selected={selected === item.id}
          reason={reason}
          onReason={setReason}
          onPress={() => setSelected(item.id)}
          onCancel={() => cancel.mutate({ id: item.id, reason })}
        />
      )}
    />
  );
}

const BookingRow = memo(function BookingRow({
  item,
  selected,
  reason,
  onReason,
  onPress,
  onCancel,
}: {
  item: SalesBookingRow;
  selected: boolean;
  reason: string;
  onReason: (value: string) => void;
  onPress: () => void;
  onCancel: () => void;
}) {
  const { colors, styles } = useScreenTheme();

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={onPress}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.ref}>{item.status}</Text>
        <Text style={styles.date}>{item.bookingDate}</Text>
      </View>
      <Text style={styles.project}>
        {item.developerName ? `${item.developerName} · ` : ""}
        {item.projectName}
      </Text>
      <Text style={styles.meta}>
        {item.unitReference ?? "No unit"}
        {item.configuration ? ` · ${item.configuration}` : ""}
      </Text>
      <Text style={styles.lead}>
        {item.customerName ?? "Lead"} · {item.salesOwnerName}
      </Text>
      <Text style={styles.price}>{formatPrice(item.saleValueRs)}</Text>
      {selected && item.status !== "cancelled" ? (
        <View>
          <TextInput
            style={styles.search}
            placeholder="Cancellation reason"
            placeholderTextColor={colors.textMuted}
            value={reason}
            onChangeText={onReason}
          />
          <Pressable onPress={onCancel}>
            <Text style={styles.ref}>Cancel booking</Text>
          </Pressable>
        </View>
      ) : null}
      {item.cancellationReason ? <Text style={styles.meta}>{item.cancellationReason}</Text> : null}
    </Pressable>
  );
});

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    centered: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.background,
    },
    searchWrap: {
      padding: spacing.md,
      paddingBottom: spacing.sm,
    },
    search: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      color: colors.text,
      backgroundColor: colors.card,
    },
    notice: {
      ...typography.caption,
      color: colors.textMuted,
      marginBottom: spacing.sm,
    },
    empty: {
      ...typography.body,
      color: colors.textMuted,
      textAlign: "center",
      marginTop: spacing.xl,
      paddingHorizontal: spacing.md,
    },
    card: {
      marginHorizontal: spacing.md,
      marginBottom: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardPressed: {
      opacity: 0.9,
    },
    cardHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.xs,
    },
    ref: {
      ...typography.caption,
      color: colors.primary,
      fontWeight: "600",
      fontFamily: "monospace",
    },
    date: {
      ...typography.caption,
      color: colors.textMuted,
    },
    project: {
      ...typography.body,
      color: colors.text,
      fontWeight: "600",
    },
    meta: {
      ...typography.caption,
      color: colors.textMuted,
      marginTop: 2,
    },
    lead: {
      ...typography.caption,
      color: colors.text,
      marginTop: spacing.xs,
    },
    price: {
      ...typography.body,
      color: colors.text,
      fontWeight: "600",
      marginTop: spacing.xs,
    },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
