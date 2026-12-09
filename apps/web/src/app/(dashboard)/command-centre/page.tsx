"use client";

import { AdminDashboardView } from "@/components/dashboard/admin-dashboard-view";
import { OverviewSectionsSkeleton } from "@/components/dashboard/dashboard-skeletons";
import { useSession } from "@/hooks/use-session";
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
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Only an admin or manager can open the command centre.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Command centre</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
          These figures come from the existing dashboard and report sources. Property sale value is
          not company revenue. Incentive release still waits for an approved disbursement record.
        </p>
      </div>
      <nav className="flex flex-wrap gap-3 text-sm">
        {SOURCES.map(([href, label]) => (
          <Link key={href} href={href} className="underline">
            {label}
          </Link>
        ))}
      </nav>
      <Suspense fallback={<OverviewSectionsSkeleton />}>
        <AdminDashboardView enabled />
      </Suspense>
    </div>
  );
}
