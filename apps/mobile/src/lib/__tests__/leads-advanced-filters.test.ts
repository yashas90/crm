jest.mock("@/lib/auth", () => ({
  getCurrentUserId: jest.fn().mockReturnValue("user-99"),
  getUser: jest.fn().mockReturnValue({ role: "manager" }),
  normalizeRole: (role: string) => role,
}));

import { getCurrentUserId, getUser } from "@/lib/auth";
import {
  clearMobileLeadFilters,
  composeMobileLeadListQuery,
  countActiveMobileLeadFilters,
  defaultMobileLeadFilters,
  filtersForOwnershipScope,
  mobileFiltersToApiParams,
} from "@/lib/leads-advanced-filters";

const mockGetCurrentUserId = getCurrentUserId as jest.MockedFunction<typeof getCurrentUserId>;
const mockGetUser = getUser as jest.MockedFunction<typeof getUser>;

describe("defaultMobileLeadFilters", () => {
  it("returns scope all with empty status/source/temperature for managers", () => {
    const f = defaultMobileLeadFilters();
    expect(f.scope).toBe("all");
    expect(f.status).toBe("");
    expect(f.source).toBe("");
    expect(f.temperature).toBe("");
  });

  it("defaults agents to my scope", () => {
    const f = defaultMobileLeadFilters(true);
    expect(f.scope).toBe("my");
  });
});

describe("countActiveMobileLeadFilters", () => {
  it("returns 0 for defaults", () => {
    expect(countActiveMobileLeadFilters(defaultMobileLeadFilters())).toBe(0);
  });

  it("counts scope change", () => {
    const f = { ...defaultMobileLeadFilters(), scope: "my" as const };
    expect(countActiveMobileLeadFilters(f)).toBe(1);
  });

  it("does not count my scope as active for agents", () => {
    const f = defaultMobileLeadFilters(true);
    expect(countActiveMobileLeadFilters(f, { isAgent: true })).toBe(0);
  });

  it("counts status filter", () => {
    const f = { ...defaultMobileLeadFilters(), status: "contacted" };
    expect(countActiveMobileLeadFilters(f)).toBe(1);
  });

  it("counts multiple active filters", () => {
    const f = {
      ...defaultMobileLeadFilters(),
      scope: "my" as const,
      status: "contacted",
      temperature: "hot",
    };
    expect(countActiveMobileLeadFilters(f)).toBe(3);
  });
});

describe("mobileFiltersToApiParams", () => {
  it("returns empty object for default filters", () => {
    const params = mobileFiltersToApiParams(defaultMobileLeadFilters());
    expect(params.status).toBeUndefined();
    expect(params.temperature).toBeUndefined();
    expect(params.assignedTo).toBeUndefined();
  });

  it("adds assignedTo=userId for my scope", () => {
    mockGetCurrentUserId.mockReturnValue("user-99");
    const f = { ...defaultMobileLeadFilters(), scope: "my" as const };
    const params = mobileFiltersToApiParams(f);
    expect(params.assignedTo).toBe("user-99");
  });

  it("adds unassigned=true and duplicate exclusion for unassigned scope", () => {
    const f = { ...defaultMobileLeadFilters(), scope: "unassigned" as const };
    const params = mobileFiltersToApiParams(f);
    expect(params.unassigned).toBe("true");
    expect(params.excludeDuplicates).toBe("true");
  });

  it("adds teamLeads=true for teams scope without duplicate exclusion", () => {
    const f = { ...defaultMobileLeadFilters(), scope: "teams" as const };
    const params = mobileFiltersToApiParams(f);
    expect(params.teamLeads).toBe("true");
    expect(params.excludeDuplicates).toBeUndefined();
    expect(params.status).toBeUndefined();
  });

  it("passes status, source, temperature directly", () => {
    const f = {
      ...defaultMobileLeadFilters(),
      status: "contacted",
      source: "website",
      temperature: "hot",
    };
    const params = mobileFiltersToApiParams(f);
    expect(params.status).toBe("contacted");
    expect(params.exactStatus).toBe("true");
    expect(params.source).toBe("website");
    expect(params.temperature).toBe("hot");
  });

  it("forces assignedTo and strips cross-book flags for agents", () => {
    mockGetUser.mockReturnValue({ role: "agent" } as ReturnType<typeof getUser>);
    mockGetCurrentUserId.mockReturnValue("user-99");
    const f = { ...defaultMobileLeadFilters(true), scope: "unassigned" as const };
    const params = mobileFiltersToApiParams(f);
    expect(params.assignedTo).toBe("user-99");
    expect(params.unassigned).toBeUndefined();
    expect(params.teamLeads).toBeUndefined();
    expect(params.excludeDuplicates).toBeUndefined();
  });

  it("sends stored new status and a separate last-24-hours window", () => {
    const now = new Date("2026-12-16T05:00:00.000Z");
    const params = mobileFiltersToApiParams(
      { ...defaultMobileLeadFilters(), status: "new", datePreset: "last_24_hours" },
      now,
    );
    expect(params.status).toBe("new");
    expect(params.exactStatus).toBe("true");
    expect(params.dateFrom).toBe("2026-12-15T05:00:00.000Z");
    expect(params.dateTo).toBe("2026-12-16T05:00:00.000Z");
  });
});

describe("ownership and clear filters", () => {
  it("drops a previous New status when My, All, or Team is chosen", () => {
    const current = {
      ...defaultMobileLeadFilters(),
      scope: "all" as const,
      status: "new",
      source: "Meta Ads",
      temperature: "hot",
      datePreset: "last_24_hours" as const,
    };
    for (const scope of ["my", "all", "teams"] as const) {
      const next = filtersForOwnershipScope({ ...current, scope });
      expect(next.scope).toBe(scope);
      expect(next.status).toBe("");
      expect(next.source).toBe("Meta Ads");
      expect(next.temperature).toBe("hot");
      expect(next.datePreset).toBe("last_24_hours");
    }
  });

  it("clears secondary filters and keeps the selected ownership scope", () => {
    const cleared = clearMobileLeadFilters({
      ...defaultMobileLeadFilters(),
      scope: "teams",
      status: "new",
      source: "website",
      temperature: "hot",
      datePreset: "last_24_hours",
    });
    expect(cleared.scope).toBe("teams");
    expect(cleared.status).toBe("");
    expect(cleared.source).toBe("");
    expect(cleared.temperature).toBe("");
    expect(cleared.datePreset).toBe("all");
  });
});

describe("composeMobileLeadListQuery", () => {
  const now = new Date("2026-12-16T05:00:00.000Z");

  it("includes every assigned lead when My Leads has no status filter", () => {
    mockGetUser.mockReturnValue({ role: "manager" } as ReturnType<typeof getUser>);
    const params = composeMobileLeadListQuery({
      stage: "all",
      filters: { ...defaultMobileLeadFilters(), scope: "my" },
      search: "",
      isAgent: false,
      userId: "user-99",
      now,
    });
    expect(params.assignedTo).toBe("user-99");
    expect(params.status).toBeUndefined();
    expect(params.exactStatus).toBeUndefined();
    expect(params.activeOnly).toBeUndefined();
    expect(params.excludeNew).toBeUndefined();
    expect(params.excludeDuplicates).toBeUndefined();
    expect(params.dateFrom).toBeUndefined();
  });

  it("requests stored New inside My Leads and can add Last 24 Hours separately", () => {
    mockGetUser.mockReturnValue({ role: "agent" } as ReturnType<typeof getUser>);
    const params = composeMobileLeadListQuery({
      stage: "new",
      filters: { ...defaultMobileLeadFilters(true), datePreset: "last_24_hours" },
      search: "",
      isAgent: true,
      userId: "user-99",
      now,
    });
    expect(params.assignedTo).toBe("user-99");
    expect(params.status).toBe("new");
    expect(params.exactStatus).toBe("true");
    expect(params.dateFrom).toBe("2026-12-15T05:00:00.000Z");
    expect(params.dateTo).toBe("2026-12-16T05:00:00.000Z");
    expect(params.excludeDuplicates).toBeUndefined();
  });

  it("does not keep New when the composed ownership view is All", () => {
    mockGetUser.mockReturnValue({ role: "manager" } as ReturnType<typeof getUser>);
    const cleared = filtersForOwnershipScope({
      ...defaultMobileLeadFilters(),
      scope: "my",
      status: "new",
    });
    const params = composeMobileLeadListQuery({
      stage: "all",
      filters: { ...cleared, scope: "all" },
      search: "",
      isAgent: false,
      userId: "user-99",
      now,
    });
    expect(params.assignedTo).toBeUndefined();
    expect(params.status).toBeUndefined();
    expect(params.exactStatus).toBeUndefined();
  });
});
