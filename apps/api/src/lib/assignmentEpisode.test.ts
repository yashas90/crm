import { describe, expect, it } from "vitest";
import { decideAssignmentEpisode } from "./assignmentEpisode.js";

describe("decideAssignmentEpisode touch", () => {
  it("allocates one episode for an assigned lead that has none and does not replace it", () => {
    const decision = decideAssignmentEpisode({
      assignedTo: "agent-1",
      assignmentEpisodeId: null,
      nextAssignedTo: "agent-1",
      mode: "touch",
    });
    expect(decision.assignedTo).toBe("agent-1");
    expect(decision.assignmentEpisodeId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(decision.episodeReplaced).toBe(false);
  });

  it("keeps the episode that a new assignment already created", () => {
    const decision = decideAssignmentEpisode({
      assignedTo: "agent-1",
      assignmentEpisodeId: "11111111-1111-1111-1111-111111111111",
      nextAssignedTo: "agent-1",
      mode: "touch",
    });
    expect(decision.assignmentEpisodeId).toBe("11111111-1111-1111-1111-111111111111");
    expect(decision.episodeReplaced).toBe(false);
  });
});
