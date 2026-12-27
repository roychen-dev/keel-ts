export type TraceOutcome = "ok" | "rejected" | "error";

export interface TraceEvent {
  readonly timestamp: string;
  readonly opId: string;
  readonly component: string;
  readonly phase: string;
  readonly decision: string;
  readonly outcome: TraceOutcome;
  readonly details?: Readonly<Record<string, unknown>>;
}

export interface TraceSink {
  emit(event: TraceEvent): void;
}

export class NullTraceSink implements TraceSink {
  public emit(_event: TraceEvent): void {
    // Intentionally empty no-op sink for zero-overhead default execution.
  }
}

export class MemoryTraceSink implements TraceSink {
  private readonly buffer: TraceEvent[] = [];

  public emit(event: TraceEvent): void {
    this.buffer.push(event);
  }

  public events(): readonly TraceEvent[] {
    return this.buffer;
  }

  public toJsonl(): string {
    return this.buffer.map((event) => JSON.stringify(event)).join("\n");
  }
}

export function buildTraceEvent(event: TraceEvent): TraceEvent {
  const { timestamp, opId, component, phase, decision, outcome, details } = event;
  const base = { timestamp, opId, component, phase, decision, outcome };
  return details === undefined ? base : { ...base, details };
}
