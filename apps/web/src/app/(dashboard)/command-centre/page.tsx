"use client";

import { AdminDashboardView } from "@/components/dashboard/admin-dashboard-view";
import { OverviewSectionsSkeleton } from "@/components/dashboard/dashboard-skeletons";
import { PageHeader } from "@/components/layout/page-header";
import { useSession } from "@/hooks/use-session";
import { Button } from "@propninja/ui/button";
import Link from "next/link";
import { Suspense } from "react";

const SOURCES = [
  ["/analytics", "Analytics"],
  ["/reports", "Reports"],
  ["/reports/revenue", "Revenue pipeline"],
  ["/bookings", "Bookings"],
  ["/incentives", "Incentives"],
] as const;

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
        actions={SOURCES.map(([href, label]) => (
          <Button key={href} variant="outline" size="sm" asChild>
            <Link href={href}>{label}</Link>
          </Button>
        ))}
      />
      <Suspense fallback={<OverviewSectionsSkeleton />}>
        <AdminDashboardView enabled />
      </Suspense>
    </div>
  );
}
