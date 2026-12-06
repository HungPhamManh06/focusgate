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

/**
 * The migration that introduced each public Rank read RPC.
 *
 * `/rank`, `/rank/history` and `/rank/achievements` are server-rendered, so a
 * hosted database that is behind the deployed code makes every request fail the
 * same way: `rpc_get_rank_overview()` (for example) simply does not exist. That
 * is a provisioning problem, not a code bug, and the generic error boundary
 * cannot say so — it is deliberately message-free.
 */
export const RANK_RPC_REQUIRED_MIGRATION: Readonly<Record<string, string>> = {
  rpc_ensure_current_rank_season: "20260101000022",
  rpc_get_rank_overview: "20260101000023",
  rpc_get_rank_challenges: "20260101000024",
  rpc_get_rank_achievements: "20260101000026",
  rpc_get_rank_equipped_identity: "20260101000028",
  rpc_get_rank_recent_achievements: "20260101000028",
  rpc_get_rank_overview_readonly: "20260101000029",
  rpc_get_rank_challenges_readonly: "20260101000029",
};

/**
 * Errors the app cannot fix in code: the RPC is absent (`PGRST202`, `42883`),
 * the PostgREST schema cache is stale (`PGRST002`/`PGRST205`), or the deployed
 * schema lacks a column / permission the read needs (`42703`, `42501`, `42P01`).
 */
const RANK_SCHEMA_ERROR_CODES = new Set([
  "PGRST202",
  "PGRST205",
  "PGRST002",
  "42883",
  "42P01",
  "42703",
  "42501",
]);

/**
 * True when the failure means "the hosted database does not match this build"
 * rather than "this request hit a bug". Used to turn an opaque 500 into an
 * actionable hint; it never changes control flow and never fabricates data.
 */
export function isRankSchemaDriftError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string" && RANK_SCHEMA_ERROR_CODES.has(code)) return true;

  const message = (error as { message?: unknown }).message;
  return (
    typeof message === "string" &&
    /could not find the (function|table)|schema cache|does not exist in the schema cache|permission denied for (function|table|schema)/i.test(
      message,
    )
  );
}

/** `20260101000023` → `00023`, so logs and runbooks agree on a short label. */
function migrationLabel(migration: string): string {
  return `00${migration.slice(8)}`;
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
  /** Non-null only for schema-drift failures; names the migration to apply. */
  schemaDrift: {
    requiredMigration: string | null;
    runbook: string;
  } | null;
  message: string;
  stack: string | null;
}

const RANK_MIGRATION_RUNBOOK = "docs/SUPABASE_MIGRATION_RUNBOOK.md";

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

  // Schema drift is the one failure an operator can fix without a deploy, so it
  // is called out explicitly instead of hiding inside a generic message.
  const driftRpc = Object.keys(RANK_RPC_REQUIRED_MIGRATION).find((rpc) =>
    rawMessage.includes(`${rpc}(`),
  );
  const schemaDrift = isRankSchemaDriftError(err)
    ? {
        requiredMigration: driftRpc ? RANK_RPC_REQUIRED_MIGRATION[driftRpc]! : null,
        runbook: RANK_MIGRATION_RUNBOOK,
      }
    : null;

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
    schemaDrift,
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

export interface NextRequestInfoLike {
  path: string;
  method: string;
  /** Intentionally unused for logging so headers/cookies/tokens are never emitted. */
  headers?: unknown;
}

export interface NextRequestErrorContextLike {
  routerKind: string;
  routePath: string;
  routeType: string;
  renderSource?: string;
}

export interface NextRequestErrorDiagnosticEntry {
  tag: "focusgate.next.request_error";
  path: string;
  method: string;
  routerKind: string;
  routePath: string;
  routeType: string;
  renderSource: string | null;
  errorName: string;
  errorCode: string | null;
  errorStatus: number | null;
  errorDetails: string | null;
  errorHint: string | null;
  digest: string | null;
  message: string;
  stack: string | null;
}

/**
 * Builds a structured, redacted server log entry for Next.js `onRequestError`.
 *
 * Strips query parameters from `request.path`, never reads `request.headers`,
 * and redacts credentials/JWTs/emails from error metadata and stack traces.
 */
export function buildNextRequestErrorEntry(
  error: unknown,
  request: NextRequestInfoLike,
  context: NextRequestErrorContextLike,
): NextRequestErrorDiagnosticEntry {
  const errObj =
    typeof error === "object" && error !== null ? (error as Record<string, unknown>) : null;
  const base = buildRankDiagnosticEntry({
    route: context.routePath || "/",
    step: context.renderSource ?? context.routeType ?? "render",
    backend: "supabase",
    error,
  });

  const rawPath = typeof request.path === "string" ? request.path : "/";
  const cleanPath = rawPath.split("?")[0] || "/";
  const rawDigest =
    typeof errObj?.digest === "string" && errObj.digest.trim().length > 0
      ? errObj.digest.trim()
      : null;

  return {
    tag: "focusgate.next.request_error",
    path: cleanPath,
    method: typeof request.method === "string" ? request.method : "GET",
    routerKind: context.routerKind,
    routePath: context.routePath,
    routeType: context.routeType,
    renderSource: context.renderSource ?? null,
    errorName: base.errorName,
    errorCode: base.errorCode,
    errorStatus: base.errorStatus,
    errorDetails: base.errorDetails,
    errorHint: base.errorHint,
    digest: rawDigest ? redactSensitiveText(rawDigest) : null,
    message: base.message,
    stack: base.stack,
  };
}
