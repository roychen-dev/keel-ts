/**
 * Explicit clock abstraction for deterministic execution.
 * Why: Domain modules must never read wall-clock time directly so tests and
 * execution traces remain 100% reproducible across machines and runs.
 */
export interface Clock {
  nowIso(): string;
  nowEpochMs(): number;
}

export class FakeClock implements Clock {
  private currentMs: number;

  public constructor(initialIso = "2026-01-01T00:00:00.000Z") {
    const parsed = Date.parse(initialIso);
    if (Number.isNaN(parsed)) {
      throw new RangeError(`Invalid initial ISO timestamp: ${initialIso}`);
    }
    this.currentMs = parsed;
  }

  public nowEpochMs(): number {
    return this.currentMs;
  }

  public nowIso(): string {
    return new Date(this.currentMs).toISOString();
  }

  public advanceMs(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || deltaMs < 0) {
      throw new RangeError(`Clock cannot advance by negative or non-finite delta: ${deltaMs}`);
    }
    this.currentMs += Math.trunc(deltaMs);
  }

  public setIso(isoTimestamp: string): void {
    const parsed = Date.parse(isoTimestamp);
    if (Number.isNaN(parsed)) {
      throw new RangeError(`Invalid ISO timestamp: ${isoTimestamp}`);
    }
    this.currentMs = parsed;
  }
}
