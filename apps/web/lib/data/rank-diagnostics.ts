/**
 * Server-side diagnostics and redaction helpers for LIFE RANK data loading.
 *
 * Pure Node-compatible module (no `server-only` or `@/` imports) so unit tests
 * can exercise error preservation, redaction, and step attribution directly.
 */

export type RankBackendMode = "supabase" | "local";

export type RankLoadStep =
  | "getRankOverview"
  | "getRankChallengeOverview"
  | "getRankAchievementOverview"
  | "getRankXpHistory"
  | "getV2Settings"
  | "getWorkspace";

export interface SupabaseRpcErrorLike {
  message: string;
  code?: string | null;
  details?: string | null;
  hint?: string | null;
  status?: number | null;
}

export class RankRpcError extends Error {
  readonly code?: string;
  readonly details?: string;
  readonly hint?: string;
  readonly status?: number;

  constructor(
    message: string,
    metadata: {
      code?: string;
      details?: string;
      hint?: string;
      status?: number;
      cause?: unknown;
    } = {},
  ) {
    super(message, metadata.cause !== undefined ? { cause: metadata.cause } : undefined);
    this.name = "RankRpcError";
    if (metadata.code) this.code = metadata.code;
    if (metadata.details) this.details = metadata.details;
    if (metadata.hint) this.hint = metadata.hint;
    if (typeof metadata.status === "number") this.status = metadata.status;
  }
}

export function createRankRpcError(
  error: SupabaseRpcErrorLike,
  fallbackMessage = "Rank RPC failed.",
): RankRpcError {
  const message =
    typeof error.message === "string" && error.message.trim().length > 0
      ? error.message
      : fallbackMessage;
  return new RankRpcError(message, {
    code: typeof error.code === "string" && error.code.length > 0 ? error.code : undefined,
    details:
      typeof error.details === "string" && error.details.length > 0 ? error.details : undefined,
    hint: typeof error.hint === "string" && error.hint.length > 0 ? error.hint : undefined,
    status: typeof error.status === "number" ? error.status : undefined,
    cause: error,
  });
}

/**
 * Redacts credentials, JWTs, cookies, connection strings, and email addresses
 * before writing diagnostic logs.
 */
export function redactSensitiveText(input: string): string {
  return input
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g, "[REDACTED_JWT]")
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[REDACTED]")
    .replace(/\b(postgres(?:ql)?:\/\/)[^@\s]+@/gi, "$1[REDACTED]@")
    .replace(
      /\b(access_token|refresh_token|service_role(?:_key)?|supabase_service_role_key|apikey|api_key|authorization|set-cookie|cookie|sb-[a-z0-9-]+-auth-token)\s*([=:])\s*([^\s,;]+)/gi,
      "$1$2[REDACTED]",
    )
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]");
}

export interface RankDiagnosticEntry {
  tag: "focusgate.rank.error";
  route: string;
  step: RankLoadStep | string;
  backend: RankBackendMode;
  supabaseConfigured: boolean;
  errorName: string;
  errorCode: string | null;
  errorStatus: number | null;
  errorDetails: string | null;
  errorHint: string | null;
  message: string;
  stack: string | null;
}

export function buildRankDiagnosticEntry(input: {
  route: string;
  step: RankLoadStep | string;
  backend: RankBackendMode;
  error: unknown;
}): RankDiagnosticEntry {
  const err = input.error;
  const errObj =
    typeof err === "object" && err !== null ? (err as Record<string, unknown>) : null;

  const rawName =
    err instanceof Error && err.name ? err.name : typeof errObj?.name === "string" ? errObj.name : "UnknownError";
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof errObj?.message === "string"
        ? errObj.message
        : String(err);
  const rawStack = err instanceof Error && typeof err.stack === "string" ? err.stack : null;

  const rawCode = typeof errObj?.code === "string" && errObj.code.length > 0 ? errObj.code : null;
  const rawStatus = typeof errObj?.status === "number" ? errObj.status : null;
  const rawDetails =
    typeof errObj?.details === "string" && errObj.details.length > 0 ? errObj.details : null;
  const rawHint =
    typeof errObj?.hint === "string" && errObj.hint.length > 0 ? errObj.hint : null;

  return {
    tag: "focusgate.rank.error",
    route: input.route,
    step: input.step,
    backend: input.backend,
    supabaseConfigured: input.backend === "supabase",
    errorName: rawName,
    errorCode: rawCode ? redactSensitiveText(rawCode) : null,
    errorStatus: rawStatus,
    errorDetails: rawDetails ? redactSensitiveText(rawDetails) : null,
    errorHint: rawHint ? redactSensitiveText(rawHint) : null,
    message: redactSensitiveText(rawMessage),
    stack: rawStack ? redactSensitiveText(rawStack) : null,
  };
}

/**
 * Runs Rank server data loaders concurrently while attributing any failure to
 * its exact step in structured, redacted server logs.
 *
 * Failures are never downgraded to fake XP, empty achievements, or zero progress:
 * if any loader rejects, every failure is logged and the first error is re-thrown.
 */
export async function loadRankWithDiagnostics<
  TSteps extends Record<string, () => Promise<unknown>>,
>(
  route: string,
  backend: RankBackendMode,
  steps: TSteps,
  logError: (line: string) => void = (line) => console.error(line),
): Promise<{ [K in keyof TSteps]: Awaited<ReturnType<TSteps[K]>> }> {
  const entries = Object.entries(steps) as [keyof TSteps & string, () => Promise<unknown>][];
  const settled = await Promise.allSettled(entries.map(([, loader]) => loader()));

  let firstFailure: unknown = null;
  let hasFailure = false;
  const output: Record<string, unknown> = {};

  for (let i = 0; i < entries.length; i += 1) {
    const [step] = entries[i]!;
    const result = settled[i]!;
    if (result.status === "fulfilled") {
      output[step] = result.value;
    } else {
      if (!hasFailure) {
        hasFailure = true;
        firstFailure = result.reason;
      }
      const diagnostic = buildRankDiagnosticEntry({
        route,
        step,
        backend,
        error: result.reason,
      });
      logError(JSON.stringify(diagnostic));
    }
  }

  if (hasFailure) {
    throw firstFailure instanceof Error
      ? firstFailure
      : new Error(redactSensitiveText(String(firstFailure)), { cause: firstFailure });
  }

  return output as { [K in keyof TSteps]: Awaited<ReturnType<TSteps[K]>> };
}
