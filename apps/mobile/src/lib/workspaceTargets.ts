export type WorkspaceTargetMetric = {
  configured?: boolean;
  actual?: number | null;
  target?: number | null;
  state?: string;
  actualState?: string;
};

export type WorkspaceTargetPayload = {
  mandatoryDailyAssessment?: boolean;
  pendingDaily?: string | null;
  pendingMonthly?: string | null;
  dailyCalls?: WorkspaceTargetMetric;
  monthlyCalls?: WorkspaceTargetMetric;
  monthlyBookings?: WorkspaceTargetMetric;
};

function metricLine(label: string, metric: WorkspaceTargetMetric | undefined): string {
  if (!metric?.configured) return `${label} not set`;
  if (metric.state === "explicit_zero" || metric.target === 0) {
    return `${label} ${metric.actual ?? 0}/0`;
  }
  return `${label} ${metric.actual ?? 0}/${metric.target ?? 0}`;
}

/** Formats the workspace target payload. It does not calculate achievements. */
export function workspaceTargetText(targets: WorkspaceTargetPayload | undefined): string {
  if (!targets) return "";
  const lines = [
    metricLine("Daily attempts", targets.dailyCalls),
    metricLine("Monthly calls", targets.monthlyCalls),
  ];
  if (targets.mandatoryDailyAssessment === false) {
    lines.push("Monday actuals are shown. Daily achievement is not required.");
  }
  if (targets.monthlyBookings?.actualState === "unavailable") {
    lines.push("Booking achievement unavailable");
  }
  if (targets.pendingDaily) lines.push(`Next daily ${targets.pendingDaily}`);
  if (targets.pendingMonthly) lines.push(`Next monthly ${targets.pendingMonthly}`);
  return lines.join(". ");
}
