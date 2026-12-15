"use client";

import { PageHeader } from "@/components/layout/page-header";
import { useSession } from "@/hooks/use-session";
import { apiGet, apiPost } from "@/lib/apiClient";
import { Button } from "@propninja/ui/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState } from "react";

type CallingRow = {
  recordId: string;
  name: string;
  phone: string;
  city: string | null;
  status: string;
  callAttempts: number;
};

type CallingWorkspace = {
  available: number;
  dailyLimit: number;
  allocatedToday: number;
  remainingQuota: number;
  pending: number;
  attempted: number;
  connected: number;
  notConnected: number;
  interested: number;
  convertedLeads: number;
};

type TeamRow = {
  agentId: string;
  agentName: string;
  dailyLimit: number;
  allocatedToday: number;
  remaining: number;
  pending: number;
  attempted: number;
  connected: number;
  notConnected: number;
  interested: number;
  convertedLeads: number;
};

type AllocationResult = {
  message: string;
  denialReason: string | null;
  contactsAssigned: number;
};

const OUTCOMES = [
  ["interested", "Interested"],
  ["not_interested", "Not interested"],
  ["callback", "Callback"],
  ["no_answer", "Not answered"],
  ["busy", "Busy"],
  ["invalid", "Invalid number"],
] as const;

function defaultFollowUpLocal() {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function MyCallingDataPage() {
  const { session } = useSession();
  const role = session?.role ?? "agent";
  const isAgent = role === "agent";
  const canSeeTeam = role === "manager" || role === "admin";
  const client = useQueryClient();
  const requestKey = useRef<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string>("interested");
  const [followUp, setFollowUp] = useState(defaultFollowUpLocal);
  const [callbackAt, setCallbackAt] = useState(defaultFollowUpLocal);
  const [notes, setNotes] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);

  const stats = useQuery({
    queryKey: ["my-calling-data", "stats"],
    queryFn: () => apiGet<CallingWorkspace>("/api/agent/calling-data/stats"),
    enabled: isAgent,
  });
  const list = useQuery({
    queryKey: ["my-calling-data", "list"],
    queryFn: () => apiGet<CallingRow[]>("/api/agent/calling-data"),
    enabled: isAgent,
  });
  const team = useQuery({
    queryKey: ["my-calling-data", "team"],
    queryFn: () =>
      apiGet<{ availableEligible: number; agents: TeamRow[] }>("/api/calling-data/team"),
    enabled: canSeeTeam,
  });

  const request = useMutation({
    mutationFn: () => {
      requestKey.current ??= crypto.randomUUID();
      return apiPost<AllocationResult>("/api/agent/request-data", {
        idempotencyKey: requestKey.current,
      });
    },
    onSuccess: async (result) => {
      requestKey.current = null;
      setNote(result.message || result.denialReason || "Request finished.");
      await Promise.all([
        client.invalidateQueries({ queryKey: ["my-calling-data", "stats"] }),
        client.invalidateQueries({ queryKey: ["my-calling-data", "list"] }),
      ]);
    },
    onError: (error: Error) => setNote(error.message),
  });

  const save = useMutation({
    mutationFn: () => {
      if (!activeId) throw new Error("Choose a contact");
      return apiPost<{ message: string; leadCode: string | null }>("/api/agent/log-outcome", {
        recordId: activeId,
        outcome,
        notes: notes || null,
        followUpAt: outcome === "interested" ? new Date(followUp).toISOString() : null,
        callbackTime: outcome === "callback" ? new Date(callbackAt).toISOString() : null,
      });
    },
    onSuccess: async (result) => {
      setNote(result.message);
      setActiveId(null);
      setNotes("");
      await Promise.all([
        client.invalidateQueries({ queryKey: ["my-calling-data"] }),
        client.invalidateQueries({ queryKey: ["leads"] }),
      ]);
    },
    onError: (error: Error) => setNote(error.message),
  });

  const workspace = stats.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My calling data"
        description="Raw uploaded contacts stay here until you save Interested. Request Data assigns them to you. It does not create a sales lead."
        actions={
          isAgent ? (
            <Button type="button" disabled={request.isPending} onClick={() => request.mutate()}>
              Request Data
            </Button>
          ) : null
        }
      />

      {note ? (
        <p className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800">
          {note}
        </p>
      ) : null}

      {isAgent && workspace ? (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="Available" value={workspace.available} />
          <Stat label="Daily limit" value={workspace.dailyLimit} />
          <Stat label="Allocated today" value={workspace.allocatedToday} />
          <Stat label="Remaining" value={workspace.remainingQuota} />
          <Stat label="Pending" value={workspace.pending} />
          <Stat label="Attempted" value={workspace.attempted} />
          <Stat label="Connected" value={workspace.connected} />
          <Stat label="Not connected" value={workspace.notConnected} />
          <Stat label="Interested" value={workspace.interested} />
          <Stat label="Converted leads" value={workspace.convertedLeads} />
        </dl>
      ) : null}

      {isAgent ? (
        <div className="overflow-x-auto rounded-md border border-slate-200 bg-white text-slate-900">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Phone</th>
                <th className="px-3 py-2">City</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {(list.data ?? []).map((row) => (
                <tr key={row.recordId} className="border-t border-slate-100">
                  <td className="px-3 py-2">{row.name}</td>
                  <td className="px-3 py-2">{row.phone}</td>
                  <td className="px-3 py-2">{row.city ?? "—"}</td>
                  <td className="px-3 py-2">
                    {row.status} · {row.callAttempts}
                  </td>
                  <td className="px-3 py-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setActiveId(row.recordId)}
                    >
                      Save outcome
                    </Button>
                  </td>
                </tr>
              ))}
              {(list.data ?? []).length === 0 ? (
                <tr>
                  <td className="px-3 py-6 text-slate-500" colSpan={5}>
                    No calling contacts yet. Use Request Data.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : null}

      {isAgent && activeId ? (
        <form
          className="space-y-3 rounded-md border border-slate-200 bg-white p-4 text-slate-900"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <p className="text-sm font-medium">Save the call outcome</p>
          <label className="block text-sm">
            Outcome
            <select
              className="mt-1 block h-9 rounded-md border border-slate-300 px-2"
              value={outcome}
              onChange={(event) => setOutcome(event.target.value)}
            >
              {OUTCOMES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {outcome === "interested" ? (
            <label className="block text-sm">
              Follow-up
              <input
                className="mt-1 block h-9 rounded-md border border-slate-300 px-2"
                type="datetime-local"
                value={followUp}
                onChange={(event) => setFollowUp(event.target.value)}
                required
              />
            </label>
          ) : null}
          {outcome === "callback" ? (
            <label className="block text-sm">
              Callback
              <input
                className="mt-1 block h-9 rounded-md border border-slate-300 px-2"
                type="datetime-local"
                value={callbackAt}
                onChange={(event) => setCallbackAt(event.target.value)}
                required
              />
            </label>
          ) : null}
          <label className="block text-sm">
            Notes
            <input
              className="mt-1 block h-9 w-full max-w-md rounded-md border border-slate-300 px-2"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={save.isPending}>
              Save
            </Button>
            <Button type="button" variant="outline" onClick={() => setActiveId(null)}>
              Cancel
            </Button>
            <Button variant="outline" asChild>
              <Link href="/leads">Open leads</Link>
            </Button>
          </div>
        </form>
      ) : null}

      {canSeeTeam ? (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Team quota</h2>
          <p className="text-sm text-slate-600">
            Eligible inventory: {team.data?.availableEligible ?? "—"}. Customer phone, email, and
            contact links are not on this view.
          </p>
          <div className="overflow-x-auto rounded-md border border-slate-200 bg-white text-slate-900">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  {[
                    "Employee",
                    "Limit",
                    "Allocated",
                    "Remaining",
                    "Pending",
                    "Attempted",
                    "Connected",
                    "Not connected",
                    "Interested",
                    "Converted",
                  ].map((label) => (
                    <th key={label} className="px-3 py-2">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(team.data?.agents ?? []).map((agent) => (
                  <tr key={agent.agentId} className="border-t border-slate-100">
                    <td className="px-3 py-2">{agent.agentName}</td>
                    <td className="px-3 py-2">{agent.dailyLimit}</td>
                    <td className="px-3 py-2">{agent.allocatedToday}</td>
                    <td className="px-3 py-2">{agent.remaining}</td>
                    <td className="px-3 py-2">{agent.pending}</td>
                    <td className="px-3 py-2">{agent.attempted}</td>
                    <td className="px-3 py-2">{agent.connected}</td>
                    <td className="px-3 py-2">{agent.notConnected}</td>
                    <td className="px-3 py-2">{agent.interested}</td>
                    <td className="px-3 py-2">{agent.convertedLeads}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-slate-900">
      <dt className="text-xs uppercase text-slate-500">{label}</dt>
      <dd className="text-xl font-semibold">{value}</dd>
    </div>
  );
}
