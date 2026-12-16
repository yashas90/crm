import {
  MOBILE_LEAD_STAGES,
  defaultMobileLeadsStage,
  stageForFilterStatus,
  stageQueryForLeadSearch,
  stageToLeadQuery,
} from "../leads-stage";

describe("leads-stage", () => {
  it("defaults to the unfiltered book", () => {
    expect(defaultMobileLeadsStage()).toBe("all");
  });

  it("exposes all, active, new, pending, overdue, follow_up, hot", () => {
    expect(MOBILE_LEAD_STAGES.map((s) => s.id)).toEqual([
      "all",
      "active",
      "new",
      "pending",
      "overdue",
      "follow_up",
      "hot",
    ]);
  });

  it("leaves All without a status or freshness filter", () => {
    expect(stageToLeadQuery("all")).toEqual({});
  });

  it("maps active to the open pipeline excluding stored new", () => {
    expect(stageToLeadQuery("active")).toEqual({
      activeOnly: "true",
      excludeNew: "true",
    });
  });

  it("maps pending to the stored contacted status", () => {
    expect(stageToLeadQuery("pending")).toEqual({
      status: "contacted",
      exactStatus: "true",
    });
  });

  it("maps new to the stored new status", () => {
    expect(stageToLeadQuery("new")).toEqual({
      status: "new",
      exactStatus: "true",
    });
    expect(stageToLeadQuery("new").dateFrom).toBeUndefined();
  });

  it("maps hot to hot temperature", () => {
    expect(stageToLeadQuery("hot")).toEqual({ temperature: "hot" });
  });

  it("omits stage filters when the user is searching a phone", () => {
    expect(stageQueryForLeadSearch("new", "9480008899")).toEqual({});
    expect(stageQueryForLeadSearch("all", "")).toEqual({});
  });

  it("keeps All, New, Pending, and Hot on the server enquiry sort", () => {
    for (const stage of ["all", "pending", "new", "hot"] as const) {
      expect(stageToLeadQuery(stage).orderByFollowUp).toBeUndefined();
    }
  });

  it("maps overdue / follow_up to follow-up date windows", () => {
    const overdue = stageToLeadQuery("overdue");
    expect(overdue.activeOnly).toBe("true");
    expect(overdue.orderByFollowUp).toBe("true");
    expect(overdue.followUpDueBefore).toBeTruthy();
    expect(overdue.followUpDueAfter).toBeUndefined();

    const followUp = stageToLeadQuery("follow_up");
    expect(followUp.activeOnly).toBe("true");
    expect(followUp.orderByFollowUp).toBe("true");
    expect(followUp.followUpDueAfter).toBeTruthy();
    expect(followUp.followUpDueBefore).toBeUndefined();
  });

  it("maps a cleared status back to All and a chosen New status to New", () => {
    expect(stageForFilterStatus("")).toBe("all");
    expect(stageForFilterStatus("new")).toBe("new");
    expect(stageForFilterStatus("contacted")).toBe("pending");
    expect(stageForFilterStatus("won")).toBe("active");
  });
});
