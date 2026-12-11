"use client";

import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { type LeadRow, useLeads } from "@/hooks/use-leads";
import { type PipelineStageView, usePipelineStages } from "@/hooks/use-pipeline-stages";
import { apiPatch } from "@/lib/apiClient";
import { toast } from "@/lib/toast";
import { formatINR } from "@propninja/types/money";
import { Button } from "@propninja/ui/button";
import { cn } from "@propninja/ui/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Flame, Phone, Settings2, Snowflake, Sun, User } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

const TEMP_ICONS: Record<string, { icon: typeof Flame; className: string }> = {
  hot: { icon: Flame, className: "text-rose-500" },
  warm: { icon: Sun, className: "text-amber-500" },
  cold: { icon: Snowflake, className: "text-sky-400" },
};

function LeadCard({
  lead,
  stages,
  onStatusChange,
  selected,
  onSelect,
}: {
  lead: LeadRow;
  stages: PipelineStageView[];
  onStatusChange: (id: string, status: string) => void;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const isOverdue = lead.nextFollowupAt ? new Date(lead.nextFollowupAt) < new Date() : false;

  return (
    <div
      className={cn(
        "group rounded-xl border bg-white p-3 shadow-sm transition-all hover:-translate-y-px hover:shadow-md dark:bg-white/5",
        selected ? "border-primary" : "border-slate-200 dark:border-white/10",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          className="min-w-0 truncate text-left text-sm font-medium hover:text-primary hover:underline"
          onClick={() => onSelect(lead.id)}
        >
          {lead.firstName} {lead.lastName}
        </button>
        <Link href={`/leads/${lead.id}`} className="shrink-0 text-xs underline">
          Open
        </Link>
        {lead.temperature && TEMP_ICONS[lead.temperature]
          ? (() => {
              const { icon: TempIcon, className } = TEMP_ICONS[lead.temperature]!;
              return (
                <TempIcon
                  className={cn("h-3.5 w-3.5 shrink-0", className)}
                  aria-label={lead.temperature}
                />
              );
            })()
          : null}
      </div>

      {lead.phone ? (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Phone className="h-3 w-3 shrink-0" />
          {lead.phone}
        </p>
      ) : null}

      {lead.assignedUser ? (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
          <User className="h-3 w-3 shrink-0" />
          {lead.assignedUser.name}
        </p>
      ) : null}

      {lead.nextFollowupAt ? (
        <p
          className={cn(
            "mt-1 flex items-center gap-1.5 text-xs",
            isOverdue ? "text-rose-600 font-medium" : "text-muted-foreground",
          )}
        >
          <CalendarClock className="h-3 w-3 shrink-0" />
          {new Date(lead.nextFollowupAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}
        </p>
      ) : null}

      {lead.estimatedValue ? (
        <p className="mt-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          {formatINR(Number(lead.estimatedValue))}
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        {stages
          .filter((s) => s.key !== lead.leadStatus)
          .map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => onStatusChange(lead.id, s.key)}
              className="rounded px-1.5 py-0.5 text-[10px] bg-muted hover:bg-muted-foreground/20 text-muted-foreground"
            >
              → {s.label}
            </button>
          ))}
      </div>
    </div>
  );
}

function KanbanColumn({
  stage,
  leads,
  total,
  stages,
  onStatusChange,
  selectedId,
  onSelect,
}: {
  stage: PipelineStageView;
  leads: LeadRow[];
  total: number;
  stages: PipelineStageView[];
  onStatusChange: (id: string, status: string) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const totalValue = leads.reduce(
    (sum, l) => sum + (l.estimatedValue ? Number(l.estimatedValue) : 0),
    0,
  );

  return (
    <div className="flex min-w-[220px] flex-1 flex-col gap-2">
      <div className={cn("rounded-xl border px-3 py-2", stage.color)} style={stage.colorStyle}>
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">{stage.label}</span>
          <span className="rounded-full bg-background/80 px-2 py-0.5 text-xs font-bold">
            {total}
          </span>
        </div>
        {totalValue > 0 ? (
          <p className="mt-0.5 text-xs text-muted-foreground">{formatINR(totalValue)}</p>
        ) : null}
      </div>

      <div
        className="flex flex-col gap-2 overflow-y-auto"
        style={{ maxHeight: "calc(100vh - 260px)" }}
      >
        {leads.map((lead) => (
          <LeadCard
            key={lead.id}
            lead={lead}
            stages={stages}
            onStatusChange={onStatusChange}
            selected={selectedId === lead.id}
            onSelect={onSelect}
          />
        ))}
        {leads.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/40 py-8 text-center text-xs text-muted-foreground">
            No leads
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function PipelinePage() {
  const qc = useQueryClient();
  const { data: stages = [], isLoading: stagesLoading } = usePipelineStages();

  const params = { pageSize: "200", activeOnly: "true" };
  const { data, isLoading: leadsLoading } = useLeads(params);
  const leads = data?.items ?? [];

  async function handleStatusChange(id: string, status: string) {
    try {
      await apiPatch(`/api/leads/${id}`, { leadStatus: status });
      await qc.invalidateQueries({ queryKey: ["leads"] });
      toast.success(`Moved to ${status}`);
    } catch {
      toast.error("Failed to update status");
    }
  }

  const byStage = Object.fromEntries(
    stages.map((s) => [s.key, leads.filter((l) => l.leadStatus === s.key)]),
  );

  const isLoading = stagesLoading || leadsLoading;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = leads.find((lead) => lead.id === selectedId) ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pipeline"
        description="Visual overview of leads across all stages. Hover a card to move it."
        actions={
          <Button asChild variant="outline" size="sm" className="h-8 gap-1.5">
            <Link href="/settings/pipeline-stages">
              <Settings2 className="h-3.5 w-3.5" />
              Configure stages
            </Link>
          </Button>
        }
      />

      <PagePanel title="Stages" description="Active leads grouped by the current pipeline stage.">
        {isLoading ? (
          <p className="text-muted-foreground">Loading pipeline...</p>
        ) : (
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
            <div className="flex gap-3 overflow-x-auto pb-1">
              {stages.map((stage) => (
                <KanbanColumn
                  key={stage.key}
                  stage={stage}
                  stages={stages}
                  leads={byStage[stage.key] ?? []}
                  total={byStage[stage.key]?.length ?? 0}
                  onStatusChange={handleStatusChange}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                />
              ))}
            </div>
            <aside aria-label="Selected lead" className="space-y-2 text-sm">
              {selected ? (
                <>
                  <h3 className="text-base font-semibold">
                    {selected.firstName} {selected.lastName}
                  </h3>
                  <p>
                    {selected.leadStatus}
                    {selected.assignedUser?.name ? ` · ${selected.assignedUser.name}` : ""}
                  </p>
                  <p>
                    Estimate{" "}
                    {selected.estimatedValue ? formatINR(Number(selected.estimatedValue)) : "—"}
                  </p>
                  <p>
                    Next follow-up{" "}
                    {selected.nextFollowupAt
                      ? new Date(selected.nextFollowupAt).toLocaleString("en-IN")
                      : "None"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Stage changes still use the existing status action on the card. Booking value
                    here is the lead estimate, not a new booking record.
                  </p>
                  <Link className="underline" href={`/leads/${selected.id}`}>
                    Open customer
                  </Link>
                  <Link className="block underline" href="/bookings">
                    Bookings
                  </Link>
                </>
              ) : (
                <p className="text-muted-foreground">
                  Select a card to see the estimate and next follow-up.
                </p>
              )}
            </aside>
          </div>
        )}
      </PagePanel>
    </div>
  );
}
