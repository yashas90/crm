"use client";

import { AdminDashboardView } from "@/components/dashboard/admin-dashboard-view";
import { OverviewSectionsSkeleton } from "@/components/dashboard/dashboard-skeletons";
import { MorningBrief } from "@/components/dashboard/morning-brief";
import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { NeuButton } from "@/components/ui/neubrutal";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/hooks/use-session";
import { Button } from "@propninja/ui/button";
import Link from "next/link";
import { Suspense, useState } from "react";

export default function DashboardPage() {
  const { session, ready } = useSession();
  const role = ready ? (session?.role ?? null) : null;
  const [showBrief, setShowBrief] = useState(false);
  const [showOverview, setShowOverview] = useState(false);

  if (!ready || !role) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-4 w-72" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const workspaceAction = (
    <Button variant="outline" asChild>
      <Link href="/workspace">Open sales workspace</Link>
    </Button>
  );

  if (role === "agent") {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Home"
          description="Today's brief, then the sales workspace for the book you own."
          actions={workspaceAction}
        />
        <PagePanel title="Morning brief" description="Calls, follow-ups, and visits due today.">
          <MorningBrief />
        </PagePanel>
      </div>
    );
  }

  if (role === "manager") {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Home"
          description="Your brief, with the team overview available when you need it."
          actions={
            <>
              {workspaceAction}
              <NeuButton type="button" onClick={() => setShowOverview((open) => !open)}>
                {showOverview ? "Hide team overview" : "Team overview"}
              </NeuButton>
            </>
          }
        />
        <PagePanel title="Morning brief" description="Calls, follow-ups, and visits due today.">
          <MorningBrief />
        </PagePanel>
        {showOverview ? (
          <Suspense fallback={<OverviewSectionsSkeleton />}>
            <AdminDashboardView enabled />
          </Suspense>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Home"
        description="Organization performance, with your own morning brief on request."
        actions={
          <>
            {workspaceAction}
            <NeuButton type="button" onClick={() => setShowBrief((open) => !open)}>
              {showBrief ? "Hide my morning brief" : "My morning brief"}
            </NeuButton>
          </>
        }
      />
      {showBrief ? (
        <PagePanel title="Morning brief" description="Your personal calls, follow-ups, and visits.">
          <MorningBrief />
        </PagePanel>
      ) : null}
      <Suspense fallback={<OverviewSectionsSkeleton />}>
        <AdminDashboardView enabled />
      </Suspense>
    </div>
  );
}
