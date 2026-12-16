import { traceStability } from "@/lib/stabilityTrace";
import { useTheme } from "@/providers/theme-provider";
import { spacing, typography } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import type { ErrorInfo, ReactNode } from "react";
import { Component, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

type Props = {
  children: ReactNode;
  screenName?: string;
};

type State = {
  hasError: boolean;
  message: string | null;
};

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: null };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message?.trim() ? error.message : "Unexpected error",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    traceStability("js-error");
    console.error(
      this.props.screenName ? `[${this.props.screenName}]` : "[ErrorBoundary]",
      error.name,
      info.componentStack,
    );
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: null });
  };

  render() {
    if (this.state.hasError) {
      return <ErrorFallback message={this.state.message} onRetry={this.handleRetry} />;
    }

    return this.props.children;
  }
}

function ErrorFallback({ message, onRetry }: { message: string | null; onRetry: () => void }) {
  const { colors, styles } = useScreenTheme();
  return (
    <Pressable
      style={styles.wrap}
      onPress={onRetry}
      accessibilityRole="button"
      testID="screen-error"
    >
      <Ionicons name="warning-outline" size={48} color={colors.danger} />
      <Text style={styles.title}>Something went wrong</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <Text style={styles.hint}>Tap to retry</Text>
    </Pressable>
  );
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    wrap: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.background,
      padding: spacing.xl,
      gap: spacing.sm,
    },
    title: {
      ...typography.subheading,
      color: colors.text,
      textAlign: "center",
    },
    message: {
      color: colors.danger,
      fontSize: 13,
      textAlign: "center",
      lineHeight: 18,
      marginTop: spacing.xs,
    },
    hint: {
      color: colors.textMuted,
      fontSize: 14,
      textAlign: "center",
    },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
