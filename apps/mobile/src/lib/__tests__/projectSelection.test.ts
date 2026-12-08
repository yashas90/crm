import { projectSelectionLabel } from "../projectSelection";

describe("project selection", () => {
  it("shows the developer with the project name", () => {
    expect(projectSelectionLabel({ name: "Lake View", builderName: "Skyline" })).toBe(
      "Skyline · Lake View",
    );
  });

  it("keeps a project that has no developer", () => {
    expect(projectSelectionLabel({ name: "Lake View", builderName: "  " })).toBe("Lake View");
    expect(projectSelectionLabel({ name: "Lake View", builderName: null })).toBe("Lake View");
  });
});
