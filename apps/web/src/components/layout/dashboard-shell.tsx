"use client";

import { FirstLoginModal } from "@/components/auth/first-login-modal";
import { CommandPalette } from "@/components/layout/command-palette";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { StaleDataBanner } from "@/components/ui/stale-data-banner";
import { useNotificationSound } from "@/hooks/use-notification-sound";
import { ensureSessionCookie, isAuthenticated } from "@/lib/auth";
import { Button } from "@propninja/ui/button";
import { QueryErrorResetBoundary } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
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
  useNotificationSound();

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
          className={
            sidebarCollapsed
              ? "min-w-0 overflow-x-clip md:pl-[72px]"
              : "min-w-0 overflow-x-clip md:pl-64"
          }
        >
          <Topbar onMenuClick={() => setSidebarOpen(true)} />
          <StaleDataBanner />
          <main className="min-w-0 overflow-x-auto p-4 md:p-6 lg:p-8">
            <div className="mx-auto min-w-0 max-w-[1600px]">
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
