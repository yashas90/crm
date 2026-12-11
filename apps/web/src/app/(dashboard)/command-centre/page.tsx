"use client";

import { AdminDashboardView } from "@/components/dashboard/admin-dashboard-view";
import { OverviewSectionsSkeleton } from "@/components/dashboard/dashboard-skeletons";
import { PageHeader } from "@/components/layout/page-header";
import { useSession } from "@/hooks/use-session";
import { Suspense } from "react";

export default function CommandCentrePage() {
  const { session, ready } = useSession();
  const role = ready ? (session?.role ?? null) : null;

  if (!ready) return <OverviewSectionsSkeleton />;
  if (role !== "admin" && role !== "manager") {
    return (
      <p className="text-sm text-muted-foreground">
        Only an admin or manager can open the command centre.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Command centre"
        description="These figures come from the existing dashboard and report sources. Property sale value is not company revenue. Incentive release still waits for an approved disbursement record."
      />
      <Suspense fallback={<OverviewSectionsSkeleton />}>
        <AdminDashboardView enabled />
      </Suspense>
    </div>
  );
}
