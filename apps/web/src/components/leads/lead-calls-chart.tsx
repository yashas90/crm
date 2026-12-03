"use client";

import { EmptyState } from "@/components/common/empty-state";
import type { CallRecord } from "@/hooks/use-leads";
import { Phone } from "lucide-react";
import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type LeadCallsChartProps = {
  calls: CallRecord[];
};

export function LeadCallsChart({ calls }: LeadCallsChartProps) {
  const chartData = useMemo(() => {
    const map = new Map<string, number>();
    for (const call of calls) {
      const date = call.startedAt.slice(0, 10);
      map.set(date, (map.get(date) ?? 0) + 1);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count }));
  }, [calls]);

  if (chartData.length === 0) {
    return (
      <EmptyState
        title="No call history"
        description="Calls logged from the mobile app will show up here over time."
        icon={<Phone className="h-7 w-7" />}
      />
    );
  }

  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData}>
          <defs>
            <linearGradient id="leadCallsGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#059669" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#059669" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
          <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(value) => value.slice(5)} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
          <Tooltip />
          <Area
            type="monotone"
            dataKey="count"
            stroke="#059669"
            strokeWidth={2}
            fill="url(#leadCallsGradient)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
