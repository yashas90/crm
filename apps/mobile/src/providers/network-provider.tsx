import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { QueryErrorBanner } from "@/components/ui/QueryErrorBanner";
import { useStaleQueryBanner } from "@/hooks/useStaleQueryBanner";
import { isCallingListQueryKey } from "@/lib/callingQueueList";
import { requestCustomerCallSync } from "@/lib/customerCallSyncScheduler";
import { dataCentreScreenRetained } from "@/lib/dataCentreForegroundGuard";
import { flushLocationPingQueue } from "@/lib/locationTracking";
import { setNetworkOnline } from "@/lib/networkState";
import { flushOfflineQueue } from "@/lib/offlineQueue";
import { flushPendingDataCentreOutcomes } from "@/lib/pendingDataCentreOutcome";
import { flushPendingPersonalSimEvidence } from "@/lib/pendingPersonalSimEvidence";
import { queryClient } from "@/lib/queryClient";
import { runRefreshCycle } from "@/lib/refreshCoordinator";
import { traceStability } from "@/lib/stabilityTrace";
import { useToast } from "@/providers/toast-provider";
import NetInfo from "@react-native-community/netinfo";
import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type NetworkContextValue = {
  isOnline: boolean;
};

const NetworkContext = createContext<NetworkContextValue>({ isOnline: true });

export function NetworkProvider({ children }: { children: ReactNode }) {
  const [isOnline, setIsOnline] = useState(true);
  const showStaleBanner = useStaleQueryBanner();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const wasOffline = useRef(false);
  const offlineTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected !== false;
      setIsOnline(online);
      setNetworkOnline(online);

      if (!online) {
        if (offlineTimer.current == null) {
          offlineTimer.current = setTimeout(() => {
            wasOffline.current = true;
            offlineTimer.current = null;
          }, 1_500);
        }
        return;
      }

      if (offlineTimer.current != null) {
        clearTimeout(offlineTimer.current);
        offlineTimer.current = null;
      }

      if (wasOffline.current) {
        wasOffline.current = false;
        void queryClient.resumePausedMutations();
        // A short radio drop while the dialler is open is not a reason to refetch
        // every screen. That burst is what surfaced "Couldn't refresh".
        if (!dataCentreScreenRetained()) {
          void runRefreshCycle("reconnect", () =>
            queryClient.refetchQueries({
              type: "active",
              predicate: (query) => !isCallingListQueryKey(query.queryKey),
            }),
          );
        } else {
          traceStability("reconnect-skipped-during-call");
        }
        void Promise.all([
          flushOfflineQueue(),
          flushLocationPingQueue(),
          flushPendingPersonalSimEvidence(),
          flushPendingDataCentreOutcomes(),
          requestCustomerCallSync("online").then((result) =>
            result.status === "synced" ? result.uploaded : 0,
          ),
        ]).then(([callSynced, locationSynced, evidenceSynced, outcomeSynced, handsetSynced]) => {
          const synced =
            callSynced + locationSynced + evidenceSynced + outcomeSynced + handsetSynced;
          if (synced > 0) {
            showToast(`Synced ${synced} pending update${synced === 1 ? "" : "s"}`);
          }
        });
      }
    });

    void NetInfo.fetch().then((state) => {
      const online = state.isConnected !== false;
      setIsOnline(online);
      setNetworkOnline(online);
      if (online) {
        void flushPendingPersonalSimEvidence();
        void flushPendingDataCentreOutcomes();
        void requestCustomerCallSync("online");
      }
    });

    return () => {
      if (offlineTimer.current != null) clearTimeout(offlineTimer.current);
      unsubscribe();
    };
  }, [showToast]);

  useEffect(() => {
    traceStability("stale-banner", { state: showStaleBanner && isOnline ? "shown" : "hidden" });
  }, [isOnline, showStaleBanner]);

  const value = useMemo(() => ({ isOnline }), [isOnline]);

  return (
    <NetworkContext.Provider value={value}>
      <View style={{ flex: 1 }}>
        {children}
        {showStaleBanner && isOnline ? (
          <View
            pointerEvents="box-none"
            style={{
              position: "absolute",
              top: insets.top,
              left: 0,
              right: 0,
              zIndex: 20,
            }}
          >
            <QueryErrorBanner />
          </View>
        ) : null}
      </View>
      <OfflineBanner visible={!isOnline} />
    </NetworkContext.Provider>
  );
}

export function useNetwork() {
  return useContext(NetworkContext);
}
