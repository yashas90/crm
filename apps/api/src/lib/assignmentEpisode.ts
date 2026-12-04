import { randomUUID } from "node:crypto";

export type EpisodeMode = "explicit_assign" | "patch" | "release" | "touch";

export type EpisodeDecision = {
  assignedTo: string | null;
  assignmentEpisodeId: string | null;
  /** True when the operational episode was replaced or cleared. Lazy initialization is false. */
  episodeReplaced: boolean;
};

/**
 * Operational assignment identity. Explicit assignment always allocates a UUID.
 * A patch allocates one only when the owner changes. A touch keeps the UUID and
 * fills a null UUID on an already assigned lead.
 */
export function decideAssignmentEpisode(input: {
  assignedTo: string | null;
  assignmentEpisodeId: string | null;
  nextAssignedTo: string | null;
  mode: EpisodeMode;
}): EpisodeDecision {
  const currentOwner = input.assignedTo;
  const currentEpisode = input.assignmentEpisodeId;

  if (input.mode === "release" || input.nextAssignedTo == null) {
    return {
      assignedTo: null,
      assignmentEpisodeId: null,
      episodeReplaced: currentEpisode != null || currentOwner != null,
    };
  }

  if (input.mode === "explicit_assign") {
    return {
      assignedTo: input.nextAssignedTo,
      assignmentEpisodeId: randomUUID(),
      episodeReplaced: true,
    };
  }

  if (input.mode === "patch") {
    if (input.nextAssignedTo === currentOwner) {
      if (currentOwner && !currentEpisode) {
        return {
          assignedTo: currentOwner,
          assignmentEpisodeId: randomUUID(),
          episodeReplaced: false,
        };
      }
      return {
        assignedTo: currentOwner,
        assignmentEpisodeId: currentEpisode,
        episodeReplaced: false,
      };
    }
    return {
      assignedTo: input.nextAssignedTo,
      assignmentEpisodeId: randomUUID(),
      episodeReplaced: true,
    };
  }

  if (currentOwner && !currentEpisode) {
    return {
      assignedTo: currentOwner,
      assignmentEpisodeId: randomUUID(),
      episodeReplaced: false,
    };
  }
  return {
    assignedTo: currentOwner,
    assignmentEpisodeId: currentEpisode,
    episodeReplaced: false,
  };
}
