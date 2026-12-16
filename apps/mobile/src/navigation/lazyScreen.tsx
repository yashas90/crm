import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { useTheme } from "@/providers/theme-provider";
import { type ComponentType, type ReactNode, Suspense, lazy } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

/**
 * Keeps a navigator mounted when one screen is loading or has thrown.
 * Suspense and the error boundary sit inside the screen slot, not around the navigator.
 */
export function stableLazyScreen<P extends object>(
  Screen: ComponentType<P>,
  screenName: string,
): ComponentType<P> {
  function StableScreen(props: P) {
    return (
      <ErrorBoundary screenName={screenName}>
        <ScreenSuspense>
          <Screen {...props} />
        </ScreenSuspense>
      </ErrorBoundary>
    );
  }
  StableScreen.displayName = `Stable(${screenName})`;
  return StableScreen;
}

/** Lazy-load a named screen export (Metro code-splits the module). */
export function lazyNamed<P extends object>(
  factory: () => Promise<Record<string, ComponentType<P>>>,
  exportName: string,
): ComponentType<P> {
  const Lazy = lazy(async () => {
    const mod = await factory();
    const Comp = mod[exportName];
    if (!Comp) {
      throw new Error(`lazyNamed: export "${exportName}" not found`);
    }
    return { default: Comp };
  }) as ComponentType<P>;
  return stableLazyScreen(Lazy, exportName);
}

export function ScreenSuspense({ children }: { children: ReactNode }) {
  return <Suspense fallback={<ScreenFallback />}>{children}</Suspense>;
}

function ScreenFallback() {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.fallback, { backgroundColor: colors.background }]}
      testID="screen-fallback"
    >
      <ActivityIndicator color={colors.primary} />
      <Text style={[styles.fallbackText, { color: colors.text }]}>Loading</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  fallbackText: {
    fontSize: 14,
  },
});
