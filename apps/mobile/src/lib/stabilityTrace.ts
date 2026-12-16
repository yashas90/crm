type StabilityEvent = {
  at: number;
  event: string;
  correlationId: string;
};

const MAX_EVENTS = 40;
const events: StabilityEvent[] = [];
let sequence = 0;

/** Bounded diagnostics. Never pass phone numbers, names, tokens, or other customer data. */
export function traceStability(event: string): string {
  sequence += 1;
  const correlationId = `dc-${sequence.toString(36)}`;
  events.push({ at: Date.now(), event, correlationId });
  if (events.length > MAX_EVENTS) events.shift();
  return correlationId;
}

export function stabilityTraceSnapshot(): readonly StabilityEvent[] {
  return events.slice();
}

export function resetStabilityTraceForTests() {
  events.length = 0;
  sequence = 0;
}
