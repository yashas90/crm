"use client";

import { apiFetch } from "@/lib/apiClient";
import { useEffect, useState } from "react";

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
  leadCode: string;
  assigneeName: string;
  contactClassification: string | null;
  missingManagerAt: string | null;
};

export default function EscalationsPage() {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [breaches, setBreaches] = useState<Breach[]>([]);
  const [missing, setMissing] = useState<Breach[]>([]);
  const [message, setMessage] = useState("");

  async function load() {
    const scheduleResponse = await apiFetch<Schedule>("/api/escalations/schedule");
    const breachResponse = await apiFetch<Breach[]>("/api/escalations/breaches");
    const missingResponse = await apiFetch<Breach[]>("/api/escalations/missing-managers");
    setSchedule(scheduleResponse);
    setBreaches(breachResponse);
    setMissing(missingResponse);
  }

  useEffect(() => {
    void load().catch((error: Error) => setMessage(error.message));
  }, []);

  async function save(enabled: boolean) {
    await apiFetch("/api/escalations/schedule", {
      method: "PUT",
      body: JSON.stringify({
        enabled,
        workingDays: [0, 2, 3, 4, 5, 6],
        opensAt: "10:00",
        closesAt: "19:00",
      }),
    });
    await load();
  }

  return (
    <div className="space-y-6 p-6">
      <h1 className="text-2xl font-semibold">Personal SIM escalation</h1>
      <p className="text-sm text-muted-foreground">
        Tuesday through Sunday, 10:00 to 19:00 Asia/Kolkata. Monday is off. The first-contact
        deadline is thirty working minutes. The existing three-day inactivity SLA is unchanged.
      </p>
      <div className="flex items-center gap-3">
        <span>{schedule?.enabled ? "Enabled" : "Disabled"}</span>
        <button
          type="button"
          className="rounded-md border px-3 py-2"
          onClick={() => void save(!(schedule?.enabled ?? false))}
        >
          {schedule?.enabled ? "Disable" : "Enable"}
        </button>
      </div>
      {message ? <p className="text-sm text-destructive">{message}</p> : null}
      <section>
        <h2 className="text-lg font-medium">Breach history</h2>
        <ul className="mt-2 space-y-2">
          {breaches.map((row) => (
            <li key={row.episodeId} className="rounded-md border p-3 text-sm">
              {row.leadCode} · {row.assigneeName} · {row.contactClassification ?? "no contact yet"}
            </li>
          ))}
          {breaches.length === 0 ? <li className="text-sm text-muted-foreground">None</li> : null}
        </ul>
      </section>
      <section>
        <h2 className="text-lg font-medium">Missing manager review</h2>
        <ul className="mt-2 space-y-2">
          {missing.map((row) => (
            <li key={row.episodeId} className="rounded-md border p-3 text-sm">
              {row.episodeId}
            </li>
          ))}
          {missing.length === 0 ? <li className="text-sm text-muted-foreground">None</li> : null}
        </ul>
      </section>
    </div>
  );
}
