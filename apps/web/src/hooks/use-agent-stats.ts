"use client";

import { apiGet } from "@/lib/apiClient";
import { callingReportLiveOptions } from "@/lib/callingReportLive";
import { useQuery } from "@tanstack/react-query";

export type AgentStatsToday = {
  callsMade: number;
  callsAnswered: number;
  callsAnsweredPercent: number;
  leadsContacted: number;
  tasksCompleted: number;
  newLeadsAssigned: number;
  followUpsDone: number;
};

export type AgentStatsMonth = {
  totalCalls: number;
  answeredPercent: number;
  avgCallDurationMinutes: number;
  leadsConverted: number;
  leadsAssigned: number;
  leadsContacted: number;
  leadsAssignedVsContactedRatio: number;
  tasksCompleted: number;
  tasksOverdue: number;
  bestDay: { date: string; calls: number } | null;
};

export type AgentStatsLeaderboardEntry = {
  agentId: string;
  agentName: string;
  callsThisMonth: number;
  leadsConverted: number;
  rank: number;
};

export type AgentStats = {
  today: AgentStatsToday;
  thisMonth: AgentStatsMonth;
  callsLast7Days: { date: string; count: number }[];
  leaderboard: {
    rank: number;
    totalAgents: number;
    metric: "callsThisMonth";
    entries: AgentStatsLeaderboardEntry[];
  };
};

export function useAgentStats(agentId?: string, enabled = true) {
  const params = new URLSearchParams();
  if (agentId) params.set("agentId", agentId);
  const query = params.toString();

  return useQuery({
    queryKey: ["reports", "agent-stats", agentId ?? "me"],
    queryFn: () => apiGet<AgentStats>(`/api/reports/agent-stats${query ? `?${query}` : ""}`),
    enabled,
    ...callingReportLiveOptions(),
  });
}
