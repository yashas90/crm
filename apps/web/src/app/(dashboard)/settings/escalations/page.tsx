"use client";

import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { useSession } from "@/hooks/use-session";
import { ApiRequestError, apiFetch } from "@/lib/apiClient";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

const DAY_OPTIONS = [
  { value: 0, label: "Sun" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
];

type Schedule = {
  enabled: boolean;
  timezone?: string;
  workingDays?: number[];
  opensAt?: string;
  closesAt?: string;
  deadlineWorkingMinutes?: number;
};

type Breach = {
  episodeId: string;
  leadId: string;
  leadCode: string;
  assigneeName: string;
  startedAt: string;
  dueAt: string;
  contactClassification: string | null;
  notificationDeliveredAt: string | null;
  missingManagerAt: string | null;
};

type Missing = {
  episodeId: string;
  leadId: string;
  missingManagerAt: string | null;
  notificationRetryAt: string | null;
};

function messageOf(error: unknown): string {
  if (error instanceof ApiRequestError) return error.message;
  return error instanceof Error ? error.message : "Request failed";
}

export default function EscalationsPage() {
  const { session, ready } = useSession();
  const isAdmin = session?.role === "admin";
  const canReview = session?.role === "admin" || session?.role === "manager";
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [days, setDays] = useState<number[]>([0, 2, 3, 4, 5, 6]);
  const [opensAt, setOpensAt] = useState("10:00");
  const [closesAt, setClosesAt] = useState("19:00");
  const [breaches, setBreaches] = useState<Breach[]>([]);
  const [missing, setMissing] = useState<Missing[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    if (isAdmin) {
      const stored = await apiFetch<Schedule>("/api/escalations/schedule");
      setSchedule(stored);
      setDays(stored.workingDays ?? [0, 2, 3, 4, 5, 6]);
      setOpensAt((stored.opensAt ?? "10:00").slice(0, 5));
      setClosesAt((stored.closesAt ?? "19:00").slice(0, 5));
    }
    if (canReview) {
      setBreaches(await apiFetch<Breach[]>("/api/escalations/breaches"));
    }
    if (isAdmin) {
      setMissing(await apiFetch<Missing[]>("/api/escalations/missing-managers"));
    }
  }, [canReview, isAdmin]);

  useEffect(() => {
    if (!ready) return;
    if (!canReview) {
      setLoading(false);
      setError("You do not have access to escalation review.");
      return;
    }
    void load()
      .catch((err: unknown) => setError(messageOf(err)))
      .finally(() => setLoading(false));
  }, [ready, canReview, load]);

  async function save(enabled: boolean) {
    if (opensAt >= closesAt) {
      setError("Opening must be before closing.");
      return;
    }
    if (days.length === 0) {
      setError("Choose at least one working day.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await apiFetch("/api/escalations/schedule", {
        method: "PUT",
        body: JSON.stringify({ enabled, workingDays: days, opensAt, closesAt }),
      });
      setMessage(enabled ? "Escalation enabled." : "Escalation disabled.");
      await load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  function toggleDay(day: number) {
    setDays((current) =>
      current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort(),
    );
  }

  if (!ready || loading) return <p className="p-6 text-sm">Loading escalation settings...</p>;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Personal SIM escalation"
        description="Timezone Asia/Kolkata. Monday is off. The first-contact deadline is thirty working minutes."
      />
      <PagePanel title="Schedule and review">
        <div className="space-y-6">
          <p className="text-sm text-muted-foreground">
            A device-reported duration does not prove a person answered. The three-day inactivity
            SLA is unchanged.
          </p>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          {message ? <p className="text-sm">{message}</p> : null}
          {isAdmin && schedule ? (
            <section className="space-y-3 rounded-md border p-4">
              <p className="text-sm">{schedule.enabled ? "Enabled" : "Disabled"}</p>
              <div className="flex flex-wrap gap-2">
                {DAY_OPTIONS.map((day) => (
                  <label key={day.value} className="flex items-center gap-1 text-sm">
                    <input
                      type="checkbox"
                      checked={days.includes(day.value)}
                      onChange={() => toggleDay(day.value)}
                    />
                    {day.label}
                  </label>
                ))}
              </div>
              <div className="flex gap-3">
                <label className="text-sm">
                  Opens
                  <input
                    className="ml-2 rounded-md border px-2 py-1"
                    type="time"
                    value={opensAt}
                    onChange={(event) => setOpensAt(event.target.value)}
                  />
                </label>
                <label className="text-sm">
                  Closes
                  <input
                    className="ml-2 rounded-md border px-2 py-1"
                    type="time"
                    value={closesAt}
                    onChange={(event) => setClosesAt(event.target.value)}
                  />
                </label>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="rounded-md border px-3 py-2 text-sm"
                  disabled={saving}
                  onClick={() => void save(true)}
                >
                  Enable
                </button>
                <button
                  type="button"
                  className="rounded-md border px-3 py-2 text-sm"
                  disabled={saving}
                  onClick={() => void save(false)}
                >
                  Disable
                </button>
              </div>
            </section>
          ) : null}
          {session?.role === "manager" ? (
            <p className="text-sm text-muted-foreground">
              Schedule changes are limited to admins. You can review breaches for your team.
            </p>
          ) : null}
          {canReview ? (
            <section>
              <h2 className="text-lg font-medium">Breach history</h2>
              <ul className="mt-2 space-y-2">
                {breaches.map((row) => (
                  <li key={row.episodeId} className="rounded-md border p-3 text-sm">
                    <Link className="underline" href={`/leads/${row.leadId}`}>
                      {row.leadCode}
                    </Link>
                    {" · "}
                    {row.assigneeName}
                    {" · assigned "}
                    {new Date(row.startedAt).toLocaleString()}
                    {" · due "}
                    {new Date(row.dueAt).toLocaleString()}
                    {" · "}
                    {row.contactClassification === "timely"
                      ? "Timely contact"
                      : row.contactClassification === "late"
                        ? "Late contact"
                        : "No eligible contact yet"}
                    {" · "}
                    {row.notificationDeliveredAt ? "Notice delivered" : "Notice not delivered"}
                  </li>
                ))}
                {breaches.length === 0 ? (
                  <li className="text-sm text-muted-foreground">None</li>
                ) : null}
              </ul>
            </section>
          ) : null}
          {isAdmin ? (
            <section>
              <h2 className="text-lg font-medium">Missing manager review</h2>
              <ul className="mt-2 space-y-2">
                {missing.map((row) => (
                  <li key={row.episodeId} className="rounded-md border p-3 text-sm">
                    <Link className="underline" href={`/leads/${row.leadId}`}>
                      {row.episodeId}
                    </Link>
                    {row.notificationRetryAt
                      ? ` · retry ${new Date(row.notificationRetryAt).toLocaleString()}`
                      : " · retry paused"}
                  </li>
                ))}
                {missing.length === 0 ? (
                  <li className="text-sm text-muted-foreground">None</li>
                ) : null}
              </ul>
            </section>
          ) : null}
        </div>
      </PagePanel>
    </div>
  );
}
