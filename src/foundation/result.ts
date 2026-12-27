export const ERROR_CATEGORIES = ["user", "retryable", "invariant"] as const;

export type ErrorCategory = (typeof ERROR_CATEGORIES)[number];

/**
 * Structured, machine-readable error payload.
 * Invariant: Callers and tests must match on `code` and `category`, never by parsing `message`.
 */
export interface AppError<TCode extends string = string> {
  readonly code: TCode;
  readonly category: ErrorCategory;
  readonly message: string;
  readonly context: Readonly<Record<string, unknown>>;
  readonly hint: string;
}

export type Result<T, E extends AppError = AppError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E extends AppError>(error: E): Result<never, E> {
  return { ok: false, error };
}

export function createAppError<TCode extends string>(params: {
  code: TCode;
  category: ErrorCategory;
  message: string;
  context?: Readonly<Record<string, unknown>>;
  hint: string;
}): AppError<TCode> {
  const { code, category, message, context = {}, hint } = params;
  return { code, category, message, context, hint };
}
