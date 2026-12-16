import { traceStability } from "@/lib/stabilityTrace";
import { NativeModules } from "react-native";

type NativeExit = {
  reason?: string;
  at?: number;
  importance?: number;
  pssKb?: number;
};

type NativeLife = {
  event?: string;
  at?: number;
};

export type NativeStabilityFacts = {
  pid?: number;
  sdk?: number;
  exits?: NativeExit[];
  lifecycle?: NativeLife[];
};

const LIFE_EVENTS = new Set(["native-process-start", "activity-create", "activity-destroy"]);

/** Records native facts. Historical exits are deduped so they do not fill the ring. */
export function recordNativeStabilityFacts(facts: NativeStabilityFacts): void {
  if (facts.pid) {
    traceStability(
      "native-process-start",
      { pid: String(facts.pid), sdk: String(facts.sdk ?? "") },
      `pid-${facts.pid}`,
    );
  }
  for (const exit of facts.exits ?? []) {
    const reason = exit.reason || "UNKNOWN";
    const at = Number(exit.at) || 0;
    const event = reason === "LOW_MEMORY" ? "low-memory" : "native-exit";
    traceStability(
      event,
      {
        exitReason: reason,
        importance: String(exit.importance ?? ""),
        pssKb: String(Math.round(Number(exit.pssKb) || 0)),
      },
      `exit-${at}-${reason}`,
    );
  }
  for (const life of facts.lifecycle ?? []) {
    const event = life.event || "";
    if (!LIFE_EVENTS.has(event)) continue;
    const at = Number(life.at) || 0;
    traceStability(event, undefined, `life-${at}-${event}`);
  }
}

export async function readNativeStabilityFacts(): Promise<void> {
  const module = NativeModules.StabilityModule as
    | { getStartupFacts?: () => Promise<NativeStabilityFacts | null> }
    | undefined;
  if (!module?.getStartupFacts) return;
  try {
    const facts = await module.getStartupFacts();
    if (facts) recordNativeStabilityFacts(facts);
  } catch {
    traceStability("native-facts-unavailable");
  }
}
