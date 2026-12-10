import { Button } from "@/components/ui/Button";
import {
  type RequiredWorkPermissions,
  checkRequiredWorkPermissions,
  openAppPermissionSettings,
  requestRequiredWorkPermissions,
  startLocationTracking,
} from "@/lib/locationTracking";
import { requestIgnoreBatteryOptimizations } from "@/lib/trackingNative";
import { useTheme } from "@/providers/theme-provider";
import { colors, spacing, typography } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppState, Platform, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Props = {
  onDone: () => void;
};

/**
 * Hard gate: agents cannot enter the CRM until background location (Allow all the time /
 * Always), Android call log, and Android battery-optimization exemption are granted.
 * “While using the app” is blocked. No skip.
 */
export function LocationConsentScreen({ onDone }: Props) {
  const { colors, styles } = useScreenTheme();

  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<RequiredWorkPermissions | null>(null);
  const [attempted, setAttempted] = useState(false);

  const refresh = useCallback(async () => {
    const next = await checkRequiredWorkPermissions();
    setStatus(next);
    if (next.locationGranted) {
      void startLocationTracking();
    }
    if (next.allGranted) {
      onDone();
    }
  }, [onDone]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  async function handleContinue() {
    setLoading(true);
    setAttempted(true);
    try {
      const next = await requestRequiredWorkPermissions();
      setStatus(next);
      if (next.allGranted) {
        onDone();
      }
    } finally {
      setLoading(false);
    }
  }

  const missing: string[] = [];
  if (status && !status.locationGranted) {
    missing.push("Location — Allow all the time / Always");
  }
  if (status && !status.callLogGranted && Platform.OS === "android") {
    missing.push("Phone / Call log");
  }
  if (status && !status.batteryOptimizationIgnored && Platform.OS === "android") {
    missing.push("Battery optimization — Unrestricted / Don't optimize");
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.wrap}>
        <View style={styles.iconWrap}>
          <Ionicons name="shield-checkmark-outline" size={40} color={colors.primary} />
        </View>
        <Text style={styles.title}>Background location required</Text>
        <Text style={styles.body}>
          PropNinja requires background location set to &apos;Allow All The Time&apos; to track your
          availability. Please update this in your phone settings. Tracking continues after reboot,
          offline, and when the app is closed. Keep the PropNinja notification on.
        </Text>
        {status?.lowPowerMode ? (
          <View style={styles.missingBox}>
            <Text style={styles.missingTitle}>Low Power Mode may reduce location accuracy</Text>
            <Text style={styles.missingHint}>
              iOS Low Power Mode cannot be turned off by the app. Disable it in Settings → Battery
              for reliable tracking.
            </Text>
          </View>
        ) : null}
        {attempted && missing.length > 0 ? (
          <View style={styles.missingBox}>
            <Text style={styles.missingTitle}>Required to use PropNinja</Text>
            <Text style={styles.missingHint}>
              Open Settings → Apps → PropNinja → Permissions → Location → Allow all the time
              {Platform.OS === "android"
                ? ". Battery optimization is preventing location tracking. Please disable it for PropNinja."
                : "."}
            </Text>
            {missing.map((item) => (
              <Text key={item} style={styles.missingItem}>
                • {item}
              </Text>
            ))}
          </View>
        ) : null}
        <Text style={styles.hint}>
          Choose Allow all the time on the system prompt. Any other option keeps the app locked.
        </Text>
        <Button
          label={attempted ? "Check Again" : "Allow Background Location"}
          onPress={() => void handleContinue()}
          loading={loading}
          style={styles.primaryBtn}
        />
        <Button
          label="Open Settings"
          onPress={() => void openAppPermissionSettings()}
          variant="secondary"
          disabled={loading}
        />
        {Platform.OS === "android" && status && !status.batteryOptimizationIgnored ? (
          <Button
            label="Disable battery optimization"
            onPress={() => void requestIgnoreBatteryOptimizations().then(() => refresh())}
            variant="secondary"
            disabled={loading}
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    wrap: {
      flex: 1,
      justifyContent: "center",
      paddingHorizontal: spacing.lg,
      gap: spacing.md,
    },
    iconWrap: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: colors.card,
      alignItems: "center",
      justifyContent: "center",
      alignSelf: "center",
      marginBottom: spacing.sm,
    },
    title: {
      ...typography.heading,
      color: colors.text,
      textAlign: "center",
    },
    body: {
      color: colors.textMuted,
      fontSize: 15,
      lineHeight: 22,
      textAlign: "center",
    },
    hint: {
      color: colors.textMuted,
      fontSize: 13,
      textAlign: "center",
      marginBottom: spacing.sm,
    },
    missingBox: {
      backgroundColor: colors.card,
      borderRadius: 12,
      padding: spacing.md,
      gap: 4,
    },
    missingTitle: {
      color: colors.text,
      fontWeight: "600",
      marginBottom: 4,
    },
    missingItem: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
    },
    missingHint: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 18,
      marginTop: 8,
    },
    primaryBtn: { marginTop: spacing.sm },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
