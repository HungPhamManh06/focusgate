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
 * How a Rank read failed.
 *
 * The distinction exists because the remedy differs: an absent function needs a
 * migration, a stale PostgREST cache needs a reload, a revoked grant needs a
 * permission fix, and an unauthenticated request needs a new session. Only the
 * two schema classes are "drift"; `42501` on its own is never assumed to mean
 * the database is behind the deployed code.
 */
export type RankErrorClass =
  | "schema_missing"
  | "schema_cache_stale"
  | "permission_denied"
  | "authentication"
  | "timeout"
  | "unknown";

/** What an operator should do about a classified failure, if anything. */
export type RankErrorRemedy =
  | "apply_migration"
  | "reload_schema_cache"
  | "fix_function_grants"
  | "reauthenticate"
  | "retry";

export interface RankErrorClassification {
  errorClass: RankErrorClass;
  /** True only for `schema_missing` and `schema_cache_stale`. */
  isSchemaDrift: boolean;
  /**
   * Migration to apply. Null unless the message names exactly one RPC from
   * `RANK_RPC_REQUIRED_MIGRATION`: an absent table, column or ambiguous message
   * never gets a guessed migration.
   */
  requiredMigration: string | null;
  remedy: RankErrorRemedy | null;
  /** Short, secret-free explanation; safe to log. */
  reason: string;
}

/** An object the deployed schema does not contain (function, table, column). */
const MISSING_OBJECT_CODES = new Set(["PGRST202", "PGRST205", "42P01", "42703", "42883"]);
const MISSING_OBJECT_MESSAGE =
  /could not find the (?:function|table|column|relation)|(?:function|relation|table|column|type)\s+"?[A-Za-z0-9_.$]+(\([^)]*\))?"?\s+does not exist|does not exist in the schema cache/i;

/** PostgREST could not reach/refresh its schema cache: a reload, not a migration. */
const SCHEMA_CACHE_CODES = new Set(["PGRST002"]);
const SCHEMA_CACHE_MESSAGE = /schema cache|pg_meta/i;

/** No usable session: never evidence that the deployment lacks a migration. */
const AUTH_CODES = new Set(["PGRST301", "PGRST302"]);
const AUTH_MESSAGE =
  /not_authenticated|unauthori[sz]ed|not signed in|please sign in|missing bearer|\bJWT\b|invalid (?:api key|claim|token)|token (?:has )?expired/i;

/** The session exists but lacks the privilege: a grant problem, not drift. */
const PERMISSION_CODES = new Set(["42501"]);
const PERMISSION_MESSAGE = /permission denied|insufficient[_ ]privilege|row[- ]level security/i;

const TIMEOUT_CODES = new Set(["57014", "PGRST003", "504"]);
const TIMEOUT_MESSAGE = /timeout|timed out|canceling statement due to statement timeout/i;

interface ErrorFields {
  code: string | null;
  message: string;
  status: number | null;
}

function readErrorFields(error: unknown): ErrorFields {
  if (typeof error !== "object" || error === null) {
    return { code: null, message: typeof error === "string" ? error : "", status: null };
  }
  const record = error as Record<string, unknown>;
  return {
    code: typeof record.code === "string" && record.code.length > 0 ? record.code : null,
    message: typeof record.message === "string" ? record.message : "",
    status: typeof record.status === "number" ? record.status : null,
  };
}

/**
 * The single RPC named by a message, or null when none or several are named.
 * Callers use this to map a failure to a migration without guessing.
 */
function findNamedRankRpc(message: string): string | null {
  const named = Object.keys(RANK_RPC_REQUIRED_MIGRATION).filter((rpc) =>
    new RegExp(`(^|[^A-Za-z0-9_])${rpc}(?![A-Za-z0-9_])`).test(message),
  );
  return named.length === 1 ? named[0]! : null;
}

/**
 * Classifies one Rank failure. Pure, side-effect free and never throws.
 *
 * Order matters: authentication and permission are tested before the object
 * checks so a `42501` from a revoked grant or an expired session can never be
 * reported as a missing migration.
 */
export function classifyRankError(error: unknown): RankErrorClassification {
  const { code, message, status } = readErrorFields(error);
  const result = (
    partial: Pick<RankErrorClassification, "errorClass" | "remedy" | "reason"> &
      Partial<Pick<RankErrorClassification, "requiredMigration">>,
  ): RankErrorClassification => {
    const errorClass = partial.errorClass;
    return {
      errorClass,
      isSchemaDrift: errorClass === "schema_missing" || errorClass === "schema_cache_stale",
      requiredMigration: partial.requiredMigration ?? null,
      remedy: partial.remedy,
      reason: partial.reason,
    };
  };

  if (AUTH_CODES.has(code ?? "") || status === 401 || (message && AUTH_MESSAGE.test(message))) {
    return result({
      errorClass: "authentication",
      remedy: "reauthenticate",
      reason: "the request has no usable authenticated session",
    });
  }

  if (PERMISSION_CODES.has(code ?? "") || (message && PERMISSION_MESSAGE.test(message))) {
    return result({
      errorClass: "permission_denied",
      remedy: "fix_function_grants",
      reason: "the session lacks a grant or is blocked by row level security",
    });
  }

  if (MISSING_OBJECT_CODES.has(code ?? "") || (message && MISSING_OBJECT_MESSAGE.test(message))) {
    const rpc = findNamedRankRpc(message);
    return result({
      errorClass: "schema_missing",
      requiredMigration: rpc ? RANK_RPC_REQUIRED_MIGRATION[rpc]! : null,
      remedy: "apply_migration",
      reason: rpc
        ? `the deployed schema does not contain ${rpc}`
        : "the deployed schema is missing a function, table or column",
    });
  }

  if (SCHEMA_CACHE_CODES.has(code ?? "") || (message && SCHEMA_CACHE_MESSAGE.test(message))) {
    return result({
      errorClass: "schema_cache_stale",
      remedy: "reload_schema_cache",
      reason: "PostgREST could not read its schema cache",
    });
  }

  if (TIMEOUT_CODES.has(code ?? "") || (message && TIMEOUT_MESSAGE.test(message))) {
    return result({ errorClass: "timeout", remedy: "retry", reason: "the read timed out" });
  }

  return result({ errorClass: "unknown", remedy: null, reason: "unrecognised Rank failure" });
}

/**
 * True when the failure means "the hosted schema does not match this build"
 * (missing object or an unreadable schema cache) rather than "this request hit a
 * bug". Used to turn an opaque 500 into an actionable hint; it never changes
 * control flow and never fabricates data.
 */
export function isRankSchemaDriftError(error: unknown): boolean {
  return classifyRankError(error).isSchemaDrift;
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
  /** How the failure was classified (see `classifyRankError`). */
  errorClass: RankErrorClass;
  errorClassReason: string;
  /**
   * Non-null only for schema failures. `requiredMigration` stays null unless the
   * message names exactly one known RPC, so nothing is guessed.
   */
  schemaDrift: {
    requiredMigration: string | null;
    runbook: string;
    remedy: RankErrorRemedy;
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

  // One classification per failure. Only an absent object or an unreadable
  // schema cache is drift; a missing session or a revoked grant is not, and a
  // migration is named only when the message identifies exactly one RPC.
  const classification = classifyRankError(err);
  const schemaDrift = classification.isSchemaDrift
    ? {
        requiredMigration: classification.requiredMigration,
        runbook: RANK_MIGRATION_RUNBOOK,
        remedy: classification.remedy as RankErrorRemedy,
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
    errorClass: classification.errorClass,
    errorClassReason: classification.reason,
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
  errorClass: RankErrorClass;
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
    errorClass: base.errorClass,
    digest: rawDigest ? redactSensitiveText(rawDigest) : null,
    message: base.message,
    stack: base.stack,
  };
}
