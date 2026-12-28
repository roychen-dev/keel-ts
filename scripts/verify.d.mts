export declare const tiers: Record<string, readonly string[]>;

interface Report {
  success: boolean;
  numTotalTests: number;
  numPassedTests: number;
  numFailedTests: number;
  testResults: {
    name: string;
    message?: string;
    assertionResults: { status: string; fullName?: string; failureMessages?: string[] }[];
  }[];
}

export declare function assess(report: Report, filter: string | null, expected: string[]): {
  ok: boolean;
  error: string | undefined;
  tests: {
    total: number; executed: number; skipped: number; passed: number; failed: number;
    failures: { fullName: string; messages: string[] }[];
  };
};

export declare function verdict(tier: string, filter: string | null, steps: { ok: boolean }[]):
  { ok: boolean; complete: boolean };
