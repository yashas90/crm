import {
  apiPost,
  clearInflightGets,
  refreshAccessToken,
  setUnauthorizedHandler,
} from "@/lib/apiClient";
import {
  type SessionUser,
  clearAuth,
  getToken,
  getUser,
  isAuthenticated,
  loadAuth,
  setAuth as persistAuth,
} from "@/lib/auth";
import { requestCallLogPermission } from "@/lib/callLogNative";
import { clearDataCentreRecovery, preloadDataCentreRecovery } from "@/lib/dataCentreRecovery";
import { deferUntilIdle } from "@/lib/deferUntilIdle";
import { isTokenExpired } from "@/lib/jwt";
import { startLocationTracking, stopLocationTracking } from "@/lib/locationTracking";
import { registerPushToken } from "@/lib/pushNotifications";
import { queryClient } from "@/lib/queryClient";
import { refreshLocalFollowUpReminders } from "@/lib/refreshLocalFollowUpReminders";
import { traceStability } from "@/lib/stabilityTrace";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AppState } from "react-native";

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

type AuthContextValue = {
  status: AuthStatus;
  user: SessionUser | null;
  login: (token: string, user: SessionUser, refreshToken?: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function runAuthenticatedSideEffects() {
  void registerPushToken();
  void requestCallLogPermission();
  void startLocationTracking();
  void refreshLocalFollowUpReminders();
}

/** Light work on AppState→active — avoid re-running permission/GPS/call-log sync every dialer return. */
function runForegroundResumeEffects() {
  const token = getToken();
  if (token && isTokenExpired(token)) {
    void refreshAccessToken().catch(() => {
      traceStability("auth-refresh-failed");
    });
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<SessionUser | null>(null);

  const [bootstrapped, setBootstrapped] = useState(false);

  useEffect(() => {
    void loadAuth()
      .then(async () => {
        try {
          await preloadDataCentreRecovery();
        } catch {
          // A damaged local snapshot must not sign the employee out.
        }
        setUser(getUser());
        const signedIn = isAuthenticated();
        traceStability(signedIn ? "auth-signed-in" : "auth-signed-out");
        setStatus(signedIn ? "authenticated" : "unauthenticated");
      })
      .catch(() => setStatus("unauthenticated"))
      .finally(() => setBootstrapped(true));
  }, []);

  // Push / call-log / location / follow-ups after first paint — not on the critical path.
  useEffect(() => {
    if (status !== "authenticated") return;
    return deferUntilIdle(() => {
      runAuthenticatedSideEffects();
    }, 700);
  }, [status]);

  useEffect(() => {
    if (status !== "authenticated") return;

    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        // Do NOT call runAuthenticatedSideEffects here — RootNavigator already
        // re-evaluates permissions + startLocationTracking on active. Full side
        // effects on every dialer return stacked GPS + OS call-log sync under the
        // post-call lead-update UI.
        deferUntilIdle(() => {
          runForegroundResumeEffects();
        }, 300);
      }
    });

    return () => sub.remove();
  }, [status]);

  const login = useCallback(
    async (token: string, sessionUser: SessionUser, refreshToken?: string) => {
      queryClient.clear();
      clearInflightGets();
      await clearDataCentreRecovery();
      await persistAuth(token, sessionUser, refreshToken);
      setUser(sessionUser);
      traceStability("auth-signed-in");
      setStatus("authenticated");
      // Invalidate after paint so login UI can transition first.
      deferUntilIdle(() => {
        // stability-allow-invalidate: a new sign-in replaces the previous employee's cache
        void queryClient.invalidateQueries({ refetchType: "active" });
        runAuthenticatedSideEffects();
      }, 400);
    },
    [],
  );

  const logout = useCallback(async () => {
    const refreshToken = (await import("@/lib/auth")).getRefreshToken();
    try {
      await apiPost("/api/auth/logout", refreshToken ? { refreshToken } : {}, {
        skipSessionLogout: true,
      });
    } catch {
      // Token revocation best-effort — proceed with local logout regardless
    }
    await stopLocationTracking();
    await clearDataCentreRecovery();
    await clearAuth();
    traceStability("auth-signed-out");
    setUser(null);
    setStatus("unauthenticated");
    clearInflightGets();
    queryClient.clear();
  }, []);

  useEffect(() => {
    if (!bootstrapped) return;
    setUnauthorizedHandler(() => {
      void logout();
    });
    return () => setUnauthorizedHandler(null);
  }, [logout, bootstrapped]);

  const value = useMemo(() => ({ status, user, login, logout }), [status, user, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
