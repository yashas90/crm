"use client";

import { fetchCurrentUser, getSession, subscribeSession } from "@/lib/auth";
import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * Client session. The server snapshot is null so hydration matches.
 * After hydration the stored profile is read immediately, and one shared /api/auth/me refresh runs.
 */
export function useSession() {
  const session = useSyncExternalStore(subscribeSession, getSession, () => null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    setChecked(true);
    void fetchCurrentUser();
  }, []);

  return {
    session,
    ready: checked || session !== null,
    isAdmin: session?.role === "admin",
    isManager: session?.role === "manager",
    isAgent: session?.role === "agent",
    isFirstLogin: session?.isFirstLogin === true,
  };
}
