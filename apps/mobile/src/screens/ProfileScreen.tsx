import { ScreenScaffold } from "@/components/ScreenScaffold";
import { MyRankingBlock } from "@/components/profile/MyRankingBlock";
import { ProfilePerformanceSection } from "@/components/profile/ProfilePerformanceSection";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useCurrentUser } from "@/hooks/use-auth";
import { useTodayCallSummary } from "@/hooks/use-calls";
import { useLeadScopeCounts } from "@/hooks/use-leads";
import { useIsAdmin, useIsAgent } from "@/hooks/use-role";
import { useMyTasks } from "@/hooks/use-tasks";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { getApiUrl } from "@/lib/apiClient";
import { buildDiagnosticReport, loadStabilityTrace } from "@/lib/stabilityTrace";
import { useTheme } from "@/providers/theme-provider";
import { colors, radii, shadows, spacing, typography } from "@/theme";
import { TAB_BAR_SCROLL_PADDING } from "@/theme/layout";
import { screenStyles } from "@/theme/screen";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type ProfileScreenProps = {
  onLogout: () => void;
  onOpenUserManagement?: () => void;
  onOpenProjects?: () => void;
  onOpenBookings?: () => void;
  onOpenDocuments?: () => void;
  onOpenCallLogs?: (dateFilter?: string) => void;
  onOpenTrackingStatus?: () => void;
  onOpenSla?: () => void;
  onOpenSiteVisits?: () => void;
  onOpenWhatsApp?: () => void;
};

export function ProfileScreen({
  onLogout,
  onOpenUserManagement,
  onOpenProjects,
  onOpenBookings,
  onOpenDocuments,
  onOpenCallLogs,
  onOpenTrackingStatus,
  onOpenSla,
  onOpenSiteVisits,
  onOpenWhatsApp,
}: ProfileScreenProps) {
  const { colors, styles } = useScreenTheme();
  const { mode, setMode } = useTheme();

  const isAdmin = useIsAdmin();
  const isAgent = useIsAgent();
  const [loggingOut, setLoggingOut] = useState(false);
  const { data: user, isLoading, refetch } = useCurrentUser();
  const { data: callSummary, refetch: refetchCalls } = useTodayCallSummary();
  const { data: scopeCounts, refetch: refetchScope } = useLeadScopeCounts();
  const { data: myTasks, refetch: refetchTasks } = useMyTasks();
  const insets = useSafeAreaInsets();

  async function handleLogout() {
    setLoggingOut(true);
    try {
      onLogout();
    } finally {
      setLoggingOut(false);
    }
  }

  const pull = usePullToRefresh("profile", () =>
    Promise.all([refetch(), refetchCalls(), refetchScope(), refetchTasks()]),
  );

  const themeModes = [
    ["light", "Light"],
    ["dark", "Dark"],
    ["system", "System"],
  ] as const;

  return (
    <ScreenScaffold title="Profile" subtitle="Account, appearance, and tools">
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: TAB_BAR_SCROLL_PADDING + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={pull.refreshing}
            onRefresh={() => void pull.onRefresh()}
            tintColor={colors.primary}
          />
        }
      >
        <View
          style={[
            screenStyles.profileHeader,
            { backgroundColor: colors.sticky, borderColor: colors.border },
          ]}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {(user?.name ?? "A")
                .split(" ")
                .map((p) => p[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </Text>
          </View>
          <Text style={styles.name}>{user?.name ?? "—"}</Text>
          <Text style={styles.role}>{user?.role ?? "agent"}</Text>
        </View>

        <Text style={styles.sectionTitle}>Appearance</Text>
        <View style={styles.modeRow}>
          {themeModes.map(([value, label]) => (
            <Pressable
              key={value}
              style={[styles.modeBtn, mode === value && styles.modeBtnOn]}
              onPress={() => setMode(value)}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === value }}
            >
              <Text style={[styles.modeText, mode === value && styles.modeTextOn]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.sectionTitle}>Today's performance</Text>
        <View style={styles.statsRow}>
          <View
            style={[
              screenStyles.statCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[screenStyles.statValue, { color: colors.primary }]}>
              {callSummary?.total_calls ?? "—"}
            </Text>
            <Text style={[screenStyles.statLabel, { color: colors.textMuted }]}>Calls today</Text>
          </View>
          <View
            style={[
              screenStyles.statCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[screenStyles.statValue, { color: colors.primary }]}>
              {scopeCounts?.my ?? "—"}
            </Text>
            <Text style={[screenStyles.statLabel, { color: colors.textMuted }]}>My leads</Text>
          </View>
          <View
            style={[
              screenStyles.statCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[screenStyles.statValue, { color: colors.primary }]}>
              {myTasks?.total ?? "—"}
            </Text>
            <Text style={[screenStyles.statLabel, { color: colors.textMuted }]}>Open tasks</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>My Ranking</Text>
        <MyRankingBlock />

        <ProfilePerformanceSection onOpenCallLogs={(dateFilter) => onOpenCallLogs?.(dateFilter)} />

        <Text style={styles.sectionTitle}>Workspace</Text>
        <Card>
          {isAdmin && onOpenWhatsApp ? (
            <Button
              label="WhatsApp Blaster"
              variant="secondary"
              onPress={onOpenWhatsApp}
              style={styles.linkBtn}
            />
          ) : null}
          {onOpenProjects ? (
            <Button label="Projects & inventory" variant="secondary" onPress={onOpenProjects} />
          ) : null}
          {onOpenBookings ? (
            <Button
              label="Bookings"
              variant="secondary"
              onPress={onOpenBookings}
              style={styles.linkBtn}
            />
          ) : null}
          {onOpenDocuments ? (
            <Button
              label="Document library"
              variant="secondary"
              onPress={onOpenDocuments}
              style={styles.linkBtn}
            />
          ) : null}
          {onOpenSiteVisits ? (
            <Button
              label="My Visits"
              variant="secondary"
              onPress={onOpenSiteVisits}
              style={styles.linkBtn}
            />
          ) : null}
          {onOpenSla ? (
            <Button
              label="Lead SLA"
              variant="secondary"
              onPress={onOpenSla}
              style={styles.linkBtn}
            />
          ) : null}
          {isAgent && onOpenCallLogs ? (
            <Button
              label="Call logs"
              variant="secondary"
              onPress={onOpenCallLogs}
              style={styles.linkBtn}
            />
          ) : null}
          {onOpenTrackingStatus ? (
            <Button
              label="Tracking status"
              variant="secondary"
              onPress={onOpenTrackingStatus}
              style={styles.linkBtn}
            />
          ) : null}
          {isAdmin && onOpenUserManagement ? (
            <Button
              label="User management"
              variant="secondary"
              onPress={onOpenUserManagement}
              style={styles.linkBtn}
            />
          ) : null}
        </Card>

        <Text style={styles.sectionTitle}>Account</Text>
        <Card>
          {isLoading && !user ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <>
              <InfoRow icon="mail-outline" label="Email" value={user?.email ?? "—"} />
              <InfoRow icon="finger-print-outline" label="User ID" value={user?.id ?? "—"} mono />
            </>
          )}
        </Card>

        <Text style={styles.sectionTitle}>App</Text>
        <Card>
          {__DEV__ ? <InfoRow icon="globe-outline" label="API" value={getApiUrl()} mono /> : null}
          <InfoRow
            icon="information-circle-outline"
            label="Version"
            value={Constants.expoConfig?.version ?? "1.0.0"}
          />
          <Button
            label="Share diagnostic report"
            variant="secondary"
            onPress={() => {
              void (async () => {
                await loadStabilityTrace();
                const model =
                  Platform.OS === "android"
                    ? String((Platform.constants as { Model?: string }).Model ?? "unknown")
                    : Platform.OS;
                const report = buildDiagnosticReport({
                  appVersion: Constants.expoConfig?.version ?? "0.0.0",
                  osVersion: String(Platform.Version),
                  model,
                });
                await Share.share({ message: report });
              })();
            }}
            style={styles.linkBtn}
          />
          {Constants.expoConfig?.extra?.privacyPolicyUrl ? (
            <Button
              label="Privacy policy"
              variant="secondary"
              onPress={() => {
                const url = Constants.expoConfig?.extra?.privacyPolicyUrl as string;
                void Linking.openURL(url);
              }}
              style={styles.linkBtn}
            />
          ) : null}
        </Card>

        <Button
          label="Sign out"
          onPress={() => void handleLogout()}
          variant="danger"
          loading={loggingOut}
          style={styles.logoutBtn}
        />

        <Text style={styles.footer}>
          PropNinja uses your device SIM for outbound calls. Calls sync to the CRM in real time.
        </Text>
      </ScrollView>
    </ScreenScaffold>
  );
}

function InfoRow({
  icon,
  label,
  value,
  mono,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  mono?: boolean;
}) {
  const { colors, styles } = useScreenTheme();

  return (
    <View style={styles.row}>
      <View style={styles.rowLabel}>
        <Ionicons name={icon} size={18} color={colors.primary} />
        <Text style={styles.label}>{label}</Text>
      </View>
      <Text style={[styles.value, mono && styles.mono]} selectable>
        {value}
      </Text>
    </View>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.md },
    sectionTitle: {
      ...typography.subheading,
      color: colors.text,
      fontSize: 15,
      marginBottom: spacing.sm,
      marginTop: spacing.md,
    },
    modeRow: { flexDirection: "row", gap: spacing.sm },
    modeBtn: {
      flex: 1,
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: "center",
      justifyContent: "center",
    },
    modeBtnOn: { backgroundColor: colors.primary, borderColor: colors.primary },
    modeText: { color: colors.text, fontWeight: "700" },
    modeTextOn: { color: colors.onPrimary },
    avatar: {
      width: 80,
      height: 80,
      borderRadius: 40,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: spacing.md,
      borderWidth: 2,
      borderColor: colors.border,
      ...shadows.neuSm,
    },
    avatarText: { color: colors.onPrimary, fontSize: 28, fontWeight: "800" },
    name: { ...typography.heading, color: colors.text, fontSize: 22 },
    role: {
      color: colors.primary,
      textTransform: "capitalize",
      fontWeight: "700",
      marginTop: 4,
      fontSize: 14,
    },
    row: { gap: 6, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
    rowLabel: { flexDirection: "row", alignItems: "center", gap: 8 },
    label: { color: colors.textMuted, fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
    value: { color: colors.text, fontSize: 15, fontWeight: "600" },
    mono: { fontSize: 12, lineHeight: 18 },
    statsRow: {
      flexDirection: "row",
      gap: spacing.sm,
      marginBottom: spacing.sm,
    },
    logoutBtn: { marginTop: spacing.lg },
    linkBtn: { marginTop: spacing.sm },
    footer: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 20,
      marginTop: spacing.md,
      textAlign: "center",
    },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
