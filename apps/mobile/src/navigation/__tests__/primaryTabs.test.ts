import { isPrimaryTab, moreSection, resolveCallsRoute } from "@/navigation/primaryTabs";

describe("primary field tabs", () => {
  it("sends agents to the calling queue and everyone else to the dial pad", () => {
    expect(resolveCallsRoute(["HomeTab", "CallingTab", "DialPadTab"])).toBe("CallingTab");
    expect(resolveCallsRoute(["HomeTab", "DialPadTab"])).toBe("DialPadTab");
  });

  it("keeps pipeline, tasks, and profile behind More", () => {
    const calls = resolveCallsRoute(["CallingTab", "DialPadTab"]);
    expect(isPrimaryTab("HomeTab", calls)).toBe(true);
    expect(isPrimaryTab("LeadsTab", calls)).toBe(true);
    expect(isPrimaryTab("CallingTab", calls)).toBe(true);
    expect(isPrimaryTab("VisitsTab", calls)).toBe(true);
    expect(isPrimaryTab("DialPadTab", calls)).toBe(false);
    expect(isPrimaryTab("PipelineTab", calls)).toBe(false);
    expect(isPrimaryTab("ProfileTab", calls)).toBe(false);
    expect(isPrimaryTab("TasksTab", calls)).toBe(false);
  });

  it("groups the More sheet into work, performance, and account", () => {
    expect(moreSection("TasksTab")).toBe("Work");
    expect(moreSection("LeaderboardTab")).toBe("Performance");
    expect(moreSection("ProfileTab")).toBe("Account");
  });
});
