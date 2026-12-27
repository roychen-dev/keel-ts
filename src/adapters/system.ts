import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Clock, IdGenerator, TraceEvent, TraceSink } from "../foundation/index.js";

export class SystemClock implements Clock {
  public nowEpochMs(): number {
    return Date.now();
  }

  public nowIso(): string {
    return new Date(this.nowEpochMs()).toISOString();
  }
}

export class SystemIdGenerator implements IdGenerator {
  public nextId(prefix = "id"): string {
    return `${prefix}-${randomUUID()}`;
  }
}

export class JsonlFileTraceSink implements TraceSink {
  public constructor(private readonly filePath: string) {
    mkdirSync(dirname(filePath), { recursive: true });
  }

  public emit(event: TraceEvent): void {
    appendFileSync(this.filePath, `${JSON.stringify(event)}\n`, "utf8");
  }
}
