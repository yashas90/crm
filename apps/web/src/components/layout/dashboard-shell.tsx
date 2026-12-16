"use client";

import { FirstLoginModal } from "@/components/auth/first-login-modal";
import { CommandPalette } from "@/components/layout/command-palette";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { StaleDataBanner } from "@/components/ui/stale-data-banner";
import { useNotificationSound } from "@/hooks/use-notification-sound";
import { ensureSessionCookie, isAuthenticated } from "@/lib/auth";
import { Button } from "@propninja/ui/button";
import { cn } from "@propninja/ui/lib/utils";
import { QueryErrorResetBoundary } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { ErrorBoundary, type FallbackProps } from "react-error-boundary";

function DashboardErrorFallback({ error, resetErrorBoundary }: FallbackProps) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-8 text-center">
      <h2 className="text-xl font-semibold">Something went wrong</h2>
      <p className="max-w-md text-muted-foreground">
        {error instanceof Error
          ? error.message
          : "Please try again. If the problem persists, contact support."}
      </p>
      <Button onClick={resetErrorBoundary}>Try again</Button>
    </div>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const leadsWorkspace = pathname === "/leads";
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    if (window.localStorage.getItem("propninja.sidebar.collapsed") === "1") {
      setSidebarCollapsed(true);
    }
  }, []);

  function toggleSidebarCollapsed() {
    setSidebarCollapsed((current) => {
      const next = !current;
      window.localStorage.setItem("propninja.sidebar.collapsed", next ? "1" : "0");
      return next;
    });
  }
  const [alertsReady, setAlertsReady] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setAlertsReady(true), 800);
    return () => window.clearTimeout(id);
  }, []);
  useNotificationSound(alertsReady);

  useEffect(() => {
    if (!isAuthenticated()) {
      router.replace("/login");
      return;
    }
    ensureSessionCookie();
  }, [router]);

  return (
    <div className="relative min-h-screen bg-background text-foreground transition-all duration-300">
      <div className="relative z-10">
        <FirstLoginModal />
        <CommandPalette />
        <Sidebar
          mobileOpen={sidebarOpen}
          onMobileClose={() => setSidebarOpen(false)}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={toggleSidebarCollapsed}
        />
        <div
          className={cn(
            "min-w-0",
            leadsWorkspace ? "flex h-dvh min-h-0 flex-col overflow-hidden" : "overflow-x-clip",
            sidebarCollapsed ? "md:pl-[72px]" : "md:pl-64",
          )}
        >
          <div className={leadsWorkspace ? "shrink-0" : undefined}>
            <Topbar onMenuClick={() => setSidebarOpen(true)} />
          </div>
          <div className={leadsWorkspace ? "shrink-0" : undefined}>
            <StaleDataBanner />
          </div>
          <main
            className={
              leadsWorkspace
                ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-3 py-2 md:px-4"
                : "min-w-0 overflow-x-auto p-4 md:p-6 lg:p-8"
            }
          >
            <div
              className={
                leadsWorkspace
                  ? "flex min-h-0 min-w-0 flex-1 flex-col"
                  : "mx-auto min-w-0 max-w-[1600px]"
              }
            >
              <QueryErrorResetBoundary>
                {({ reset }) => (
                  <ErrorBoundary onReset={reset} FallbackComponent={DashboardErrorFallback}>
                    {children as ReactNode}
                  </ErrorBoundary>
                )}
              </QueryErrorResetBoundary>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
