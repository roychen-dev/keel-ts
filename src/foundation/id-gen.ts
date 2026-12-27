/**
 * Explicit identifier generator for deterministic workflows and traces.
 * Why: Direct UUID/Math.random calls make snapshots and trace assertions brittle.
 */
export interface IdGenerator {
  nextId(prefix?: string): string;
}

export class DeterministicIdGenerator implements IdGenerator {
  private readonly counters = new Map<string, number>();

  public nextId(prefix = "id"): string {
    const next = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, next);
    return `${prefix}-${String(next).padStart(4, "0")}`;
  }
}
