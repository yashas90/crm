import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { QueryErrorBanner } from "@/components/ui/QueryErrorBanner";
import { useStaleQueryBanner } from "@/hooks/useStaleQueryBanner";
import { isCallingListQueryKey } from "@/lib/callingQueueList";
import { requestCustomerCallSync } from "@/lib/customerCallSyncScheduler";
import { flushLocationPingQueue } from "@/lib/locationTracking";
import { setNetworkOnline } from "@/lib/networkState";
import { flushOfflineQueue } from "@/lib/offlineQueue";
import { flushPendingDataCentreOutcomes } from "@/lib/pendingDataCentreOutcome";
import { flushPendingPersonalSimEvidence } from "@/lib/pendingPersonalSimEvidence";
import { queryClient } from "@/lib/queryClient";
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

type NetworkContextValue = {
  isOnline: boolean;
};

const NetworkContext = createContext<NetworkContextValue>({ isOnline: true });

export function NetworkProvider({ children }: { children: ReactNode }) {
  const [isOnline, setIsOnline] = useState(true);
  const showStaleBanner = useStaleQueryBanner();
  const { showToast } = useToast();
  const wasOffline = useRef(false);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected !== false;
      setIsOnline(online);
      setNetworkOnline(online);

      if (!online) {
        wasOffline.current = true;
        return;
      }

      if (wasOffline.current) {
        wasOffline.current = false;
        void queryClient.resumePausedMutations();
        // Phone calls flicker NetInfo. Refreshing the calling queue here replaces
        // the FlatList data and Android scrolls it back to the top under the agent.
        void queryClient.invalidateQueries({
          refetchType: "active",
          predicate: (query) => !isCallingListQueryKey(query.queryKey),
        });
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

    return unsubscribe;
  }, [showToast]);

  const value = useMemo(() => ({ isOnline }), [isOnline]);

  return (
    <NetworkContext.Provider value={value}>
      <View style={{ flex: 1 }}>
        {showStaleBanner && isOnline ? <QueryErrorBanner /> : null}
        {children}
      </View>
      <OfflineBanner visible={!isOnline} />
    </NetworkContext.Provider>
  );
}

export function useNetwork() {
  return useContext(NetworkContext);
}
