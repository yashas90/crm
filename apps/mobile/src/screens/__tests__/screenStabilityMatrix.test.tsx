import { ApiRequestError, apiGet } from "@/lib/apiClient";
import { BookingsScreen } from "@/screens/BookingsScreen";
import { CallLogsScreen } from "@/screens/CallLogsScreen";
import { CallingDataScreen } from "@/screens/CallingDataScreen";
import { DialPadScreen } from "@/screens/DialPadScreen";
import { DocumentsLibraryScreen } from "@/screens/DocumentsLibraryScreen";
import { ForceUpdateScreen } from "@/screens/ForceUpdateScreen";
import { HomeScreen } from "@/screens/HomeScreen";
import { LeadCreateScreen } from "@/screens/LeadCreateScreen";
import { LeadDetailScreen } from "@/screens/LeadDetailScreen";
import { LeaderboardScreen } from "@/screens/LeaderboardScreen";
import { LeadsScreen } from "@/screens/LeadsScreen";
import { LocationConsentScreen } from "@/screens/LocationConsentScreen";
import { LoginScreen } from "@/screens/LoginScreen";
import { ManagerHomeScreen } from "@/screens/ManagerHomeScreen";
import { MyLeadDetailScreen } from "@/screens/MyLeadDetailScreen";
import { MyLeadsScreen } from "@/screens/MyLeadsScreen";
import { NotificationsScreen } from "@/screens/NotificationsScreen";
import { PipelineScreen } from "@/screens/PipelineScreen";
import { ProfileScreen } from "@/screens/ProfileScreen";
import { ProjectDetailScreen } from "@/screens/ProjectDetailScreen";
import { ProjectUnitScreen } from "@/screens/ProjectUnitScreen";
import { ProjectsScreen } from "@/screens/ProjectsScreen";
import { SiteVisitsCalendarScreen } from "@/screens/SiteVisitsCalendarScreen";
import { SiteVisitsHomeScreen } from "@/screens/SiteVisitsHomeScreen";
import { SlaScreen } from "@/screens/SlaScreen";
import { TasksScreen } from "@/screens/TasksScreen";
import { TeamCallLogsScreen } from "@/screens/TeamCallLogsScreen";
import { TodayScreen } from "@/screens/TodayScreen";
import { TrackingStatusScreen } from "@/screens/TrackingStatusScreen";
import { UserManagementScreen } from "@/screens/UserManagementScreen";
import { WhatsAppBlasterScreen } from "@/screens/WhatsAppBlasterScreen";
import { WhatsAppHomeScreen } from "@/screens/WhatsAppHomeScreen";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react-native";
import { type ComponentType, type ReactNode, useEffect } from "react";
import { AppState, FlatList, ScrollView, View } from "react-native";

jest.mock("@react-native-community/datetimepicker", () => {
  const React = require("react");
  const { View: NativeView } = require("react-native");
  return { __esModule: true, default: () => React.createElement(NativeView, null) };
});

jest.mock("@/lib/apiClient", () => {
  class RequestError extends Error {
    code: string;
    status?: number;
    constructor(code: string, message: string, _details?: unknown, status?: number) {
      super(message);
      this.name = "ApiRequestError";
      this.code = code;
      this.status = status;
    }
  }
  return {
    apiGet: jest.fn(),
    apiPost: jest.fn(),
    apiPatch: jest.fn(),
    apiPut: jest.fn(),
    apiDelete: jest.fn(),
    getApiUrl: () => "https://crm-production-e81d.up.railway.app",
    ApiRequestError: RequestError,
  };
});

jest.mock("@/lib/auth", () => {
  const actual = jest.requireActual("@/lib/auth");
  const user = { id: "user-1", name: "Agent", email: "agent@example.com", role: "admin" };
  return {
    ...actual,
    getUser: () => user,
    getCurrentUserId: () => user.id,
    isAuthenticated: () => true,
    refreshCurrentUser: jest.fn(async () => user),
  };
});

jest.mock("@/lib/phoneActions", () => {
  const actual = jest.requireActual("@/lib/phoneActions");
  return { ...actual, dialPhoneNumber: jest.fn(async () => true) };
});

jest.mock("@react-native-community/netinfo", () => ({
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true, type: "wifi" })),
  useNetInfo: () => ({ isConnected: true, isInternetReachable: true, type: "wifi" }),
}));

jest.mock("expo-location", () => ({
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  hasStartedLocationUpdatesAsync: jest.fn(async () => false),
  startLocationUpdatesAsync: jest.fn(async () => undefined),
  stopLocationUpdatesAsync: jest.fn(async () => undefined),
  Accuracy: { Balanced: 3 },
  ActivityType: { OtherNavigation: 1 },
}));

jest.mock("@/lib/callingReportLive", () => ({
  callingReportRefetchInterval: () => false,
  isCallingReportQuery: () => false,
}));

jest.mock("@/lib/dataCentreDial", () => ({
  cachedHandsetSims: jest.fn(() => null),
  listHandsetSims: jest.fn(async () => []),
  openDataCentreCallSession: jest.fn(async () => "session-1"),
}));

const mockRole: { current: "admin" | "agent" | "manager" } = { current: "admin" };
const mockUserEpoch = { current: 1 };
const mockNavigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  setOptions: jest.fn(),
  addListener: jest.fn(() => jest.fn()),
  removeListener: jest.fn(),
  dispatch: jest.fn(),
  canGoBack: jest.fn(() => true),
  isFocused: jest.fn(() => true),
  push: jest.fn(),
  replace: jest.fn(),
  pop: jest.fn(),
  setParams: jest.fn(),
  getId: jest.fn(() => "screen"),
  getState: jest.fn(() => ({ routes: [{ name: "Screen", key: "screen" }], index: 0 })),
  getParent: jest.fn(),
};
mockNavigation.getParent.mockReturnValue(mockNavigation);

jest.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: {
      id: "user-1",
      name: "Agent",
      email: "agent@example.com",
      role: mockRole.current,
      epoch: mockUserEpoch.current,
    },
    login: jest.fn(async () => undefined),
    logout: jest.fn(async () => undefined),
  }),
}));

jest.mock("@react-navigation/native", () => {
  const actual = jest.requireActual("@react-navigation/native");
  return {
    ...actual,
    useIsFocused: () => true,
    useNavigation: () => mockNavigation,
    useFocusEffect: () => undefined,
  };
});

const mockApiGet = apiGet as jest.MockedFunction<typeof apiGet>;
const appStateHandlers: Array<(state: string) => void> = [];

const row = {
  id: "row-1",
  recordId: "row-1",
  leadId: "11111111-1111-4111-8111-111111111111",
  name: "Asha Rao",
  firstName: "Asha",
  lastName: "Rao",
  type: "lead",
  payload: { leadId: "11111111-1111-4111-8111-111111111111" },
  config: { withinHours: true, enabled: true },
  phone: "+919800000001",
  status: "pending",
  title: "Asha Rao",
  label: "Asha Rao",
  city: "Bangalore",
  budget: "80L",
  propertyType: "apartment",
  bedrooms: "2",
  callAttempts: 0,
  assignedAt: "2026-12-16T04:00:00.000Z",
  createdAt: "2026-12-16T04:00:00.000Z",
  callbackScheduledAt: null,
  stage: "new",
  priority: "warm",
  visitTime: "10:00",
  fileSizeMb: 1,
  sizeMb: 1,
  activities: [] as Array<{
    id: string;
    type: string;
    metadata: Record<string, unknown>;
    createdAt: string;
  }>,
};

const brief = {
  greeting: "Hello",
  name: "Agent",
  date: "2026-12-16",
  trackingStatus: { on: true, label: "On", health: null },
  quoteOfDay: { text: "Close carefully." },
  target: {
    achievedLabel: "0",
    amountLabel: "0",
    dailyNeededLabel: "0",
    daysRemaining: 1,
    percent: 0,
    unlocked: false,
    aboveTargetPercent: 0,
  },
  teamTarget: null,
  callbacks: { overdue: [], today: [], count: 0 },
  leaderboard: {
    rank: 1,
    previousRank: null,
    trend: "same",
    nameAbove: null,
    neighborBelow: null,
    gapToNextLabel: "",
  },
  callingData: { pending: 1, calledToday: 0, interestedToday: 0, remaining: 99 },
  leads: { hot: 0, warm: 1, cold: 0, siteVisit: 0, negotiation: 0, urgent: 0 },
  teamFeed: { items: [], viewAll: { label: "All", surface: "announcements" as const } },
  schedule: { items: [] },
  appraisal: {
    quarterLabel: "Q4",
    sales: 0,
    units: 0,
    minSales: null,
    minUnits: null,
    hikePercent: 0,
    eligible: false,
    hikeAmountLabel: "0",
    mapped: false,
  },
};

const workspace = {
  kpis: {
    unattended: 0,
    overdueFollowUps: 0,
    followUpsToday: 0,
    callsLoggedToday: 0,
    eligibleTalkSecondsToday: 0,
  },
  queue: { items: [], total: 0 },
  targets: {
    pendingDaily: null,
    dailyCalls: { configured: false, actual: 0, target: null },
    monthlyCalls: { configured: false, percent: null, actual: 0, target: null },
    monthlyBookings: { actualState: "none" },
  },
};

type Mode = "ok" | "empty" | "error" | "offline";

function payload(path: string, mode: Mode): unknown {
  if (mode === "error") throw new ApiRequestError("HTTP", "failed", undefined, 500);
  if (mode === "offline") throw new ApiRequestError("NETWORK", "offline");
  const list = mode === "empty" ? [] : [row];
  if (path.includes("/api/agent/calling-data/stats")) {
    return {
      badge: list.length,
      total: list.length,
      pending: list.length,
      remaining: 99,
      callbacks: 0,
    };
  }
  if (path.includes("/units")) {
    return [
      {
        ...row,
        id: "33333333-3333-4333-8333-333333333333",
        unitNumber: "A-1",
        price: 1000000,
        status: "available",
      },
    ];
  }
  if (path.includes("/api/agent/calling-data")) return list;
  if (path.includes("daily-status") || path.includes("daily")) {
    return {
      contactsRequestedToday: list.length,
      maxDailyLimit: 100,
      remaining: 100 - list.length,
    };
  }
  if (path.includes("morning-brief")) return brief;
  if (path.includes("workspace")) return workspace;
  if (path.includes("/api/auth/me")) {
    return { id: "user-1", name: "Agent", email: "agent@example.com", role: mockRole.current };
  }
  return {
    items: list,
    data: list,
    rows: list,
    leads: list,
    users: list,
    projects: list,
    total: list.length,
    page: 1,
    pageSize: 20,
    badge: list.length,
    hot: list.length,
    remaining: 99,
    pending: list.length,
    count: list.length,
    counts: { checkedIn: 0, completed: 0, noShow: 0, scheduled: list.length },
    countdown: { days: 1, hours: 2 },
    totals: { ambiguousCalls: 0, ambiguousTalkTimeSeconds: 0 },
    snapshot: { ambiguousCalls: 0, ambiguousTalkTimeSeconds: 0 },
    byStage: { site_visit_scheduled: 0, site_visit_done: 0, new: list.length },
    queue: { items: list, total: list.length },
    ...row,
    id: row.id,
    name: row.name,
  };
}

const route = {
  key: "screen",
  name: "Screen",
  params: {
    leadId: row.leadId,
    projectId: "22222222-2222-4222-8222-222222222222",
    projectName: "Project",
    unitId: "33333333-3333-4333-8333-333333333333",
    unitNumber: "A-1",
  },
};

const screens: Array<{
  name: string;
  Screen: ComponentType<Record<string, unknown>>;
  role?: "admin" | "agent" | "manager";
}> = [
  { name: "Home", Screen: HomeScreen as ComponentType<Record<string, unknown>> },
  { name: "Today", Screen: TodayScreen as ComponentType<Record<string, unknown>> },
  { name: "My Leads", Screen: MyLeadsScreen as ComponentType<Record<string, unknown>> },
  { name: "All Leads", Screen: LeadsScreen as ComponentType<Record<string, unknown>> },
  { name: "Lead Details", Screen: LeadDetailScreen as ComponentType<Record<string, unknown>> },
  { name: "My Lead Details", Screen: MyLeadDetailScreen as ComponentType<Record<string, unknown>> },
  { name: "Lead Create", Screen: LeadCreateScreen as ComponentType<Record<string, unknown>> },
  { name: "Data Centre", Screen: CallingDataScreen as ComponentType<Record<string, unknown>> },
  {
    name: "Calling",
    Screen: CallLogsScreen as ComponentType<Record<string, unknown>>,
    role: "agent",
  },
  { name: "Dial Pad", Screen: DialPadScreen as ComponentType<Record<string, unknown>> },
  { name: "Follow-ups", Screen: TasksScreen as ComponentType<Record<string, unknown>> },
  { name: "Site Visits", Screen: SiteVisitsHomeScreen as ComponentType<Record<string, unknown>> },
  {
    name: "Site Visit Calendar",
    Screen: SiteVisitsCalendarScreen as ComponentType<Record<string, unknown>>,
  },
  { name: "Reports", Screen: TodayScreen as ComponentType<Record<string, unknown>> },
  { name: "Pipeline", Screen: PipelineScreen as ComponentType<Record<string, unknown>> },
  { name: "Leaderboard", Screen: LeaderboardScreen as ComponentType<Record<string, unknown>> },
  { name: "Notifications", Screen: NotificationsScreen as ComponentType<Record<string, unknown>> },
  { name: "Projects", Screen: ProjectsScreen as ComponentType<Record<string, unknown>> },
  {
    name: "Project Details",
    Screen: ProjectDetailScreen as ComponentType<Record<string, unknown>>,
  },
  { name: "Project Unit", Screen: ProjectUnitScreen as ComponentType<Record<string, unknown>> },
  { name: "Profile", Screen: ProfileScreen as ComponentType<Record<string, unknown>> },
  { name: "Bookings", Screen: BookingsScreen as ComponentType<Record<string, unknown>> },
  { name: "Documents", Screen: DocumentsLibraryScreen as ComponentType<Record<string, unknown>> },
  { name: "Tracking", Screen: TrackingStatusScreen as ComponentType<Record<string, unknown>> },
  { name: "SLA", Screen: SlaScreen as ComponentType<Record<string, unknown>> },
  { name: "WhatsApp", Screen: WhatsAppHomeScreen as ComponentType<Record<string, unknown>> },
  {
    name: "WhatsApp Blaster",
    Screen: WhatsAppBlasterScreen as ComponentType<Record<string, unknown>>,
  },
  { name: "Manager Home", Screen: ManagerHomeScreen as ComponentType<Record<string, unknown>> },
  { name: "Team Call Logs", Screen: TeamCallLogsScreen as ComponentType<Record<string, unknown>> },
  {
    name: "User Management",
    Screen: UserManagementScreen as ComponentType<Record<string, unknown>>,
  },
  { name: "Login", Screen: LoginScreen as ComponentType<Record<string, unknown>> },
  {
    name: "Location Consent",
    Screen: LocationConsentScreen as ComponentType<Record<string, unknown>>,
  },
  { name: "Force Update", Screen: ForceUpdateScreen as ComponentType<Record<string, unknown>> },
];

function Slot({ children, mounts }: { children: ReactNode; mounts: { n: number } }) {
  useEffect(() => {
    mounts.n += 1;
  }, [mounts]);
  return <View testID="screen-slot">{children}</View>;
}

function assertVisible(name: string) {
  const tree = screen.toJSON();
  if (tree == null) throw new Error(`${name} rendered a blank screen`);
  const nodes = Array.isArray(tree) ? tree : [tree];
  if (nodes.length === 0) throw new Error(`${name} rendered an empty container`);
}

function listSnapshot() {
  const lists = [
    ...screen.UNSAFE_root.findAllByType(FlatList),
    ...screen.UNSAFE_root.findAllByType(ScrollView),
  ];
  return lists.map((node) => ({
    contentOffset: node.props.contentOffset ?? null,
    maintainVisibleContentPosition: node.props.maintainVisibleContentPosition ?? null,
    initialScrollIndex: node.props.initialScrollIndex ?? null,
  }));
}

describe("mounted screen stability", () => {
  beforeEach(() => {
    mockRole.current = "admin";
    mockUserEpoch.current = 1;
    appStateHandlers.length = 0;
    mockApiGet.mockReset();
    jest.spyOn(AppState, "addEventListener").mockImplementation((type, handler) => {
      if (type === "change") appStateHandlers.push(handler as (state: string) => void);
      return { remove: jest.fn() };
    });
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  it.each(screens)(
    "$name stays mounted and visible across load, refresh, failure, and return",
    async ({ name, Screen, role: screenRole }) => {
      mockRole.current = screenRole ?? "admin";
      const mounts = { n: 0 };
      let mode: Mode = "ok";
      mockApiGet.mockImplementation(async (path: string) => payload(path, mode));
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: Number.POSITIVE_INFINITY } },
      });
      const props = {
        navigation: mockNavigation,
        route,
        onLogout: jest.fn(),
        onDone: jest.fn(),
        onRetry: jest.fn(),
        currentVersion: "1.0.47",
        minVersion: "1.0.31",
        updateUrl: null,
        onOpenUserManagement: jest.fn(),
        onOpenProjects: jest.fn(),
        onOpenBookings: jest.fn(),
        onOpenDocuments: jest.fn(),
        onOpenCallLogs: jest.fn(),
        onOpenTrackingStatus: jest.fn(),
        onOpenSla: jest.fn(),
        onOpenSiteVisits: jest.fn(),
        onOpenWhatsApp: jest.fn(),
      };
      function Host({ shown, mounts: slotMounts }: { shown: boolean; mounts: { n: number } }) {
        if (!shown) return <View testID="left-screen" />;
        return (
          <QueryClientProvider client={client}>
            <Slot mounts={slotMounts}>
              <Screen {...(props as Record<string, unknown>)} />
            </Slot>
          </QueryClientProvider>
        );
      }

      const view = render(<Host shown mounts={mounts} />);
      assertVisible(`${name} initial`);
      await act(async () => {
        await Promise.resolve();
      });
      assertVisible(`${name} loaded`);
      expect(mounts.n).toBe(1);
      await act(async () => {
        await client.refetchQueries();
      });

      const before = listSnapshot();
      const anchor = screen.queryByText("Asha Rao");
      mockUserEpoch.current += 1;
      view.rerender(<Host shown mounts={mounts} />);
      act(() => {
        for (const handler of appStateHandlers) {
          handler("background");
          handler("active");
        }
      });
      await act(async () => {
        await client.invalidateQueries();
      });
      assertVisible(`${name} refreshed`);
      expect(mounts.n).toBe(1);
      const after = listSnapshot();
      expect(before.every((item) => item.contentOffset == null)).toBe(true);
      expect(after.every((item) => item.contentOffset == null)).toBe(true);
      expect(after.every((item) => item.maintainVisibleContentPosition == null)).toBe(true);
      expect(after.every((item) => item.initialScrollIndex == null)).toBe(true);
      if (anchor) expect(screen.getByText("Asha Rao")).toBeTruthy();
      expect(before.every((item) => item.maintainVisibleContentPosition == null)).toBe(true);

      mode = "offline";
      await act(async () => {
        await client.invalidateQueries();
      });
      assertVisible(`${name} offline`);
      expect(mounts.n).toBe(1);

      mode = "error";
      await act(async () => {
        await client.invalidateQueries();
      });
      assertVisible(`${name} api error`);
      expect(mounts.n).toBe(1);

      mode = "empty";
      await act(async () => {
        await client.invalidateQueries();
      });
      assertVisible(`${name} empty`);
      expect(mounts.n).toBe(1);

      mode = "ok";
      mounts.n = 0;
      view.rerender(<Host shown={false} mounts={mounts} />);
      expect(screen.getByTestId("left-screen")).toBeTruthy();
      view.rerender(<Host shown mounts={mounts} />);
      await act(async () => {
        await Promise.resolve();
      });
      assertVisible(`${name} returned`);
      expect(mounts.n).toBe(1);
    },
  );
});
