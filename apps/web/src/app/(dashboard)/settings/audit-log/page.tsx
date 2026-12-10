"use client";

import { AccessDeniedEmptyState } from "@/components/common/access-denied-empty-state";
import { PageHeader, PagePanel } from "@/components/layout/page-header";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuditLogs } from "@/hooks/use-audit-logs";
import { useSession } from "@/hooks/use-session";
import { Button } from "@propninja/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@propninja/ui/card";
import { RefreshCw } from "lucide-react";
import Link from "next/link";

function formatMetadata(metadata: Record<string, unknown>): string {
  const keys = Object.keys(metadata);
  if (keys.length === 0) return "—";
  return JSON.stringify(metadata);
}

export default function AuditLogPage() {
  const { ready, isAdmin } = useSession();
  const auditQuery = useAuditLogs({ pageSize: 50 }, ready && isAdmin);

  if (ready && !isAdmin) {
    return (
      <div className="space-y-4">
        <PageHeader title="Audit log" description="Admin-only activity history." />
        <AccessDeniedEmptyState />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Settings"
        title="Audit log"
        description="Latest critical admin actions (user changes, lead deletes, projects, TCF consent)."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void auditQuery.refetch()}
            disabled={auditQuery.isFetching}
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${auditQuery.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        }
      />

      <PagePanel title="Recent events" description="Showing up to 50 most recent entries.">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent events</CardTitle>
            <CardDescription>Showing up to 50 most recent entries.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {auditQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading audit log…</p>
            ) : auditQuery.isError ? (
              <p className="text-sm text-destructive">Unable to load audit log.</p>
            ) : !auditQuery.data?.items.length ? (
              <p className="text-sm text-muted-foreground">No audit events recorded yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>User</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Entity</TableHead>
                    <TableHead>Metadata</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditQuery.data.items.map((row) => (
                    <TableRow key={row.id} className="transition-colors hover:bg-[#204060]/5">
                      <TableCell className="whitespace-nowrap text-xs text-slate-500">
                        {new Date(row.createdAt).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#204060] to-[#2d5a8a] text-[10px] font-bold text-white">
                            {row.userName
                              .split(" ")
                              .map((p: string) => p[0])
                              .join("")
                              .slice(0, 2)
                              .toUpperCase()}
                          </div>
                          <div>
                            <div className="text-sm font-medium">{row.userName}</div>
                            <div className="text-xs text-muted-foreground">{row.userEmail}</div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700 dark:bg-white/10 dark:text-slate-300">
                          {row.action}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm">
                        <div className="font-medium">{row.entityType}</div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {row.entityId}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-xs truncate font-mono text-xs text-muted-foreground">
                        {formatMetadata(row.metadata)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </PagePanel>
    </div>
  );
}
