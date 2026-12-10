import NetInfo from "@react-native-community/netinfo";
import { registerRootComponent } from "expo";
// Background location task must register before JS is suspended — keep this eager.
import "@/lib/locationTracking";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";
import App from "./App";

// Reachability against the build's explicit API. Do not probe production from another build.
// Configure before any NetInfo listeners; keep work minimal at module load.
NetInfo.configure({
  reachabilityUrl: `${getApiBaseUrl()}/health`,
  reachabilityTest: (response) => Promise.resolve(response.status >= 200 && response.status < 500),
  reachabilityLongTimeout: 60_000,
  reachabilityShortTimeout: 5_000,
  reachabilityRequestTimeout: 15_000,
});

registerRootComponent(App);
