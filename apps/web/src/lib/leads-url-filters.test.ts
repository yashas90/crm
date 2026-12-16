import { describe, expect, it } from "vitest";
import {
  buildLeadsSearchParams,
  defaultLeadsUrlFilters,
  filtersForOwnershipScope,
  leadsBaseFiltersToQuery,
  leadsFiltersToQuery,
  parseLeadsPageUrl,
  postImportLeadsFilters,
} from "./leads-url-filters";

describe("leads URL filters", () => {
  it("round-trips multiple Assign To agents", () => {
    const agentA = "550e8400-e29b-41d4-a716-446655440001";
    const agentB = "550e8400-e29b-41d4-a716-446655440002";
    const params = new URLSearchParams(`filter_assign_to=${agentA},${agentB}`);
    const parsed = parseLeadsPageUrl(params);
    expect(parsed.filters.filterAssignTo).toEqual([agentA, agentB]);

    const serialized = buildLeadsSearchParams(parsed.filters, {
      scope: parsed.scope,
      stage: parsed.stage,
    });
    expect(serialized).toContain(`filter_assign_to=${agentA}%2C${agentB}`);

    const query = leadsFiltersToQuery(parsed.filters, { scope: "all" });
    expect(query.assignedTo).toBe(`${agentA},${agentB}`);
  });

  it("round-trips ad leads filter", () => {
    const params = new URLSearchParams("ad_leads=true&scope=all&active=true");
    const parsed = parseLeadsPageUrl(params);
    expect(parsed.filters.adLeadsOnly).toBe(true);

    const serialized = buildLeadsSearchParams(parsed.filters, {
      scope: parsed.scope,
      stage: parsed.stage,
    });
    expect(serialized).toContain("ad_leads=true");
  });

  it("round-trips Meta Ads source filter (legacy Facebook Ads URL)", () => {
    const params = new URLSearchParams("source=Facebook%20Ads&active=true");
    const parsed = parseLeadsPageUrl(params);
    expect(parsed.filters.source).toBe("Meta Ads");

    const serialized = buildLeadsSearchParams(parsed.filters, {
      scope: parsed.scope,
      stage: parsed.stage,
    });
    expect(serialized).toContain("source=Meta+Ads");
  });

  it("round-trips tags filter", () => {
    const params = new URLSearchParams("tags=hot%2Cvip&active=true");
    const parsed = parseLeadsPageUrl(params);
    expect(parsed.filters.tags).toBe("hot,vip");

    const serialized = buildLeadsSearchParams(parsed.filters, {
      scope: parsed.scope,
      stage: parsed.stage,
    });
    expect(serialized).toContain("tags=hot%2Cvip");
  });

  it("writes scope to the URL without stage params for bucket scopes", () => {
    const query = buildLeadsSearchParams(
      { ...parseLeadsPageUrl(new URLSearchParams()).filters, adLeadsOnly: false },
      { scope: "deleted", stage: "active" },
    );
    expect(query).toContain("scope=deleted");
    expect(query).not.toContain("active=true");
  });

  it("parses NA leads scope from URL", () => {
    const parsed = parseLeadsPageUrl(new URLSearchParams("scope=naleads"));
    expect(parsed.scope).toBe("naleads");
  });

  it("omits active stage filter for NA leads scope", () => {
    const query = buildLeadsSearchParams(defaultLeadsUrlFilters(), {
      scope: "naleads",
      stage: "active",
    });
    expect(query).toContain("scope=naleads");
    expect(query).not.toContain("active=true");

    const apiQuery = leadsFiltersToQuery(defaultLeadsUrlFilters(), {
      scope: "naleads",
      stage: "active",
    });
    expect(apiQuery.naLeadsOnly).toBe("true");
    expect(apiQuery.activeOnly).toBeUndefined();
  });

  it("parses SLA scope and inactivity threshold from URL", () => {
    const parsed = parseLeadsPageUrl(new URLSearchParams("scope=sla&inactive_days=7"));
    expect(parsed.scope).toBe("sla");
    expect(parsed.filters.slaInactiveDays).toBe(7);

    const apiQuery = leadsFiltersToQuery(parsed.filters, { scope: "sla", stage: "active" });
    expect(apiQuery.slaOnly).toBe("true");
    expect(apiQuery.slaInactiveDays).toBe("7");
    expect(apiQuery.activeOnly).toBeUndefined();
  });

  it("includes active stage filter for unassigned scope (pipeline unassigned)", () => {
    const query = buildLeadsSearchParams(defaultLeadsUrlFilters(), {
      scope: "unassigned",
      stage: "active",
    });
    expect(query).toContain("scope=unassigned");
    expect(query).toContain("active=true");

    const apiQuery = leadsFiltersToQuery(defaultLeadsUrlFilters(), {
      scope: "unassigned",
      stage: "active",
    });
    expect(apiQuery.unassigned).toBe("true");
    expect(apiQuery.activeOnly).toBe("true");
    // Unassigned pool is mostly `new` — Active must not hide them.
    expect(apiQuery.excludeNew).toBeUndefined();
  });

  it("drops Active stage filters when searching so phone lookup can find New/NA/won/lost", () => {
    const apiQuery = leadsFiltersToQuery(
      { ...defaultLeadsUrlFilters(), search: "9480008899" },
      { scope: "all", stage: "active" },
    );
    expect(apiQuery.search).toBe("9480008899");
    expect(apiQuery.activeOnly).toBeUndefined();
    expect(apiQuery.excludeNew).toBeUndefined();
    expect(apiQuery.excludeDuplicates).toBeUndefined();
  });

  it("keeps excludeNew on Active for all/my/teams scopes", () => {
    for (const scope of ["all", "my", "teams"] as const) {
      const apiQuery = leadsFiltersToQuery(defaultLeadsUrlFilters(), {
        scope,
        stage: "active",
        userId: "user-1",
      });
      expect(apiQuery.excludeNew).toBe("true");
      expect(apiQuery.activeOnly).toBe("true");
    }
  });

  it("maps New / Pending / source filters without dropping unassigned", () => {
    const newQuery = leadsFiltersToQuery(
      { ...defaultLeadsUrlFilters(), source: "Meta Ads" },
      { scope: "unassigned", stage: "new" },
    );
    expect(newQuery.unassigned).toBe("true");
    expect(newQuery.status).toBe("new");
    expect(newQuery.source).toBe("Meta Ads");
    expect(newQuery.excludeNew).toBeUndefined();

    const pendingQuery = leadsFiltersToQuery(defaultLeadsUrlFilters(), {
      scope: "unassigned",
      stage: "pending",
    });
    expect(pendingQuery.unassigned).toBe("true");
    expect(pendingQuery.status).toBe("contacted");
  });

  it("post-import filters clear source and set batch id", () => {
    const filters = postImportLeadsFilters({ batchId: "batch-1", fileName: "leads.csv" });
    expect(filters.source).toBe("");
    expect(filters.adLeadsOnly).toBe(false);
    expect(filters.importBatchId).toBe("batch-1");
    expect(filters.importBatchLabel).toBe("leads.csv");

    const query = buildLeadsSearchParams(filters, { scope: "all", stage: "active" });
    expect(query).toContain("import_batch=batch-1");
    expect(query).not.toContain("source=");
  });

  it("includes scope assignment fields in base query for count parity", () => {
    const query = leadsBaseFiltersToQuery(defaultLeadsUrlFilters(), {
      scope: "my",
      userId: "user-1",
    });
    expect(query.assignedTo).toBe("user-1");
    expect(query.excludeDuplicates).toBeUndefined();
  });

  it("shows every owned lead when My Leads has no status filter", () => {
    const query = leadsFiltersToQuery(defaultLeadsUrlFilters(), {
      scope: "my",
      stage: "all",
      userId: "user-1",
    });
    expect(query.assignedTo).toBe("user-1");
    expect(query.status).toBeUndefined();
    expect(query.activeOnly).toBeUndefined();
    expect(query.excludeNew).toBeUndefined();
    expect(query.exactStatus).toBeUndefined();
  });

  it("treats New as the stored lead status inside the current ownership scope", () => {
    const query = leadsFiltersToQuery(defaultLeadsUrlFilters(), {
      scope: "my",
      stage: "new",
      userId: "user-1",
    });
    expect(query.assignedTo).toBe("user-1");
    expect(query.status).toBe("new");
    expect(query.exactStatus).toBe("true");
    expect(query.excludeNew).toBeUndefined();
  });

  it("clears a previously selected New status when opening My Leads", () => {
    const cleared = filtersForOwnershipScope({
      ...defaultLeadsUrlFilters(),
      status: "new",
      activeOnly: true,
      missingNextAction: true,
      search: "KIADB",
    });
    expect(cleared.status).toBe("");
    expect(cleared.activeOnly).toBe(false);
    expect(cleared.missingNextAction).toBe(false);
    expect(cleared.search).toBe("KIADB");
    const query = leadsFiltersToQuery(cleared, { scope: "my", stage: "all", userId: "admin" });
    expect(query.status).toBeUndefined();
    expect(query.assignedTo).toBe("admin");
  });

  it("requests the missing-next-action review without a conflicting stage status", () => {
    const filters = { ...defaultLeadsUrlFilters(), missingNextAction: true };
    const params = buildLeadsSearchParams(filters, { scope: "all", stage: "active" });
    expect(params).toContain("review=missing-next-action");

    const query = leadsFiltersToQuery(filters, { scope: "all", stage: "qualified" });
    expect(query.missingNextAction).toBe("true");
    expect(query.status).toBeUndefined();
    expect(query.activeOnly).toBeUndefined();
  });

  it("keeps an explicit lead status without the Active stage exclusion", () => {
    const filters = { ...defaultLeadsUrlFilters(), status: "won", activeOnly: false };
    const params = buildLeadsSearchParams(filters, { scope: "all", stage: "active" });
    expect(params).toContain("status=won");
    expect(params).not.toContain("active=true");

    const query = leadsFiltersToQuery(filters, { scope: "all", stage: "active" });
    expect(query.status).toBe("won");
    expect(query.activeOnly).toBeUndefined();
    expect(query.excludeNew).toBeUndefined();
  });
});
