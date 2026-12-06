import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  RANK_RPC_REQUIRED_MIGRATION,
  buildNextRequestErrorEntry,
  buildRankDiagnosticEntry,
  classifyRankError,
  createRankRpcError,
  isRankSchemaDriftError,
  redactSensitiveText,
} from "../lib/data/rank-diagnostics.ts";

/**
 * Phase 9.1 – Rank failure classification.
 *
 * A Rank read can fail for five different reasons and only one of them is fixed
 * by applying a migration. These tests pin the boundary down: `42501` is never
 * assumed to mean "schema drift", a stale PostgREST cache is not confused with a
 * missing function, an unauthenticated request is not reported as a broken
 * deployment, and an ordinary timeout stays an ordinary timeout.
 */

// ---------------------------------------------------------------------------
// Permission and authentication are not schema drift
// ---------------------------------------------------------------------------

test("42501 raised by a missing grant is a permission problem, not schema drift", () => {
  const error = createRankRpcError({
    message: "permission denied for function rpc_get_rank_overview",
    code: "42501",
    details: "Grant EXECUTE on the function to the authenticated role.",
    status: 403,
  });

  const classification = classifyRankError(error);
  assert.equal(classification.errorClass, "permission_denied");
  assert.equal(classification.isSchemaDrift, false);
  assert.equal(classification.requiredMigration, null);
  assert.equal(classification.remedy, "fix_function_grants");
  assert.equal(isRankSchemaDriftError(error), false);
});

test("42501 from not_authenticated is an authentication failure, not a migration failure", () => {
  const error = createRankRpcError({ message: "not_authenticated", code: "42501" });

  const classification = classifyRankError(error);
  assert.equal(classification.errorClass, "authentication");
  assert.equal(classification.isSchemaDrift, false);
  assert.equal(classification.requiredMigration, null);
  assert.equal(classification.remedy, "reauthenticate");
});

test("an expired JWT is authentication, not schema drift", () => {
  const error = createRankRpcError({
    message: "JWT expired",
    code: "PGRST301",
    status: 401,
  });

  assert.equal(classifyRankError(error).errorClass, "authentication");
  assert.equal(isRankSchemaDriftError(error), false);
});

// ---------------------------------------------------------------------------
// Missing objects are drift, and a migration is only named when unambiguous
// ---------------------------------------------------------------------------

test("a missing RPC with PGRST202 maps to the migration that introduced it", () => {
  const error = createRankRpcError({
    message: "Could not find the function public.rpc_get_rank_overview() in the schema cache",
    code: "PGRST202",
    hint: "Perhaps you meant to call the function public.rpc_get_rank_overview_readonly",
  });

  const classification = classifyRankError(error);
  assert.equal(classification.errorClass, "schema_missing");
  assert.equal(classification.isSchemaDrift, true);
  assert.equal(classification.requiredMigration, "20260101000023");
  assert.equal(classification.remedy, "apply_migration");
  assert.equal(isRankSchemaDriftError(error), true);
});

test("a missing table with 42P01 is drift but names no migration", () => {
  const error = createRankRpcError({
    message: 'relation "public.rank_xp_ledger" does not exist',
    code: "42P01",
  });

  const classification = classifyRankError(error);
  assert.equal(classification.errorClass, "schema_missing");
  assert.equal(classification.isSchemaDrift, true);
  assert.equal(classification.requiredMigration, null);
});

test("a missing column with 42703 is drift but names no migration", () => {
  const error = createRankRpcError({
    message: "column rank_quests.xp_granted does not exist",
    code: "42703",
  });

  const classification = classifyRankError(error);
  assert.equal(classification.errorClass, "schema_missing");
  assert.equal(classification.isSchemaDrift, true);
  assert.equal(classification.requiredMigration, null);
});

test("a stale PostgREST schema cache is drift with a reload remedy, not a migration", () => {
  const error = createRankRpcError({
    message: "Could not query the database for the schema cache. Retrying.",
    code: "PGRST002",
    status: 503,
  });

  const classification = classifyRankError(error);
  assert.equal(classification.errorClass, "schema_cache_stale");
  assert.equal(classification.isSchemaDrift, true);
  assert.equal(classification.requiredMigration, null);
  assert.equal(classification.remedy, "reload_schema_cache");
});

test("two RPCs named in one message never produce a guessed migration", () => {
  const error = createRankRpcError({
    message:
      "Could not find the function public.rpc_get_rank_overview() or public.rpc_get_rank_challenges() in the schema cache",
    code: "PGRST202",
  });

  const classification = classifyRankError(error);
  assert.equal(classification.errorClass, "schema_missing");
  assert.equal(classification.requiredMigration, null);
});

test("every mapped RPC points at a migration file that exists, in 0001–0029", () => {
  const migrationsDir = path.resolve(process.cwd(), "..", "..", "supabase", "migrations");
  const files = readdirSync(migrationsDir);

  for (const [rpc, migration] of Object.entries(RANK_RPC_REQUIRED_MIGRATION)) {
    assert.match(migration, /^\d{14}$/, `${rpc} must map to a timestamped migration id`);
    assert.ok(
      files.some((file) => file.startsWith(migration)),
      `${rpc} maps to ${migration}, which has no migration file`,
    );
    assert.ok(migration >= "20260101000022" && migration <= "20260101000029", `${rpc} is out of range`);
  }
});

// ---------------------------------------------------------------------------
// Ordinary failures stay ordinary
// ---------------------------------------------------------------------------

test("a statement timeout is a timeout, never schema drift", () => {
  const cancelled = createRankRpcError({
    message: "canceling statement due to statement timeout",
    code: "57014",
  });
  assert.equal(classifyRankError(cancelled).errorClass, "timeout");
  assert.equal(isRankSchemaDriftError(cancelled), false);

  const plain = createRankRpcError({ message: "Timed out acquiring connection from connection pool" });
  assert.equal(classifyRankError(plain).errorClass, "timeout");
});

test("an unrecognised failure is reported as unknown with no remedy", () => {
  const error = new Error("Rank overview query returned no data.");

  const classification = classifyRankError(error);
  assert.equal(classification.errorClass, "unknown");
  assert.equal(classification.isSchemaDrift, false);
  assert.equal(classification.requiredMigration, null);
  assert.equal(classification.remedy, null);
  assert.equal(isRankSchemaDriftError(null), false);
  assert.equal(classifyRankError("boom").errorClass, "unknown");
});

// ---------------------------------------------------------------------------
// Log entries carry the classification and never leak secrets
// ---------------------------------------------------------------------------

test("a permission failure logs its class, no schemaDrift and no secrets", () => {
  const error = createRankRpcError({
    message:
      "permission denied for function rpc_get_rank_overview for user@example.com with Bearer top-secret-token and eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.sig123",
    code: "42501",
    details: "postgres://postgres:supersecret@db.example.supabase.co:5432/postgres",
    hint: "apikey=abc123 cookie=sb-ref-auth-token=xyz",
  });

  const entry = buildRankDiagnosticEntry({
    route: "/rank",
    step: "getRankOverview",
    backend: "supabase",
    error,
  });

  assert.equal(entry.errorClass, "permission_denied");
  assert.equal(entry.schemaDrift, null);

  const serialized = JSON.stringify(entry);
  assert.doesNotMatch(
    serialized,
    /user@example\.com|top-secret-token|supersecret|abc123|sig123|sb-ref-auth-token=xyz/,
  );
  assert.match(serialized, /\[REDACTED_EMAIL\]/);
  assert.match(serialized, /\[REDACTED_JWT\]/);
});

test("an unauthenticated 42501 no longer looks like a migration failure in the log", () => {
  const entry = buildRankDiagnosticEntry({
    route: "/rank",
    step: "getV2Settings",
    backend: "supabase",
    error: createRankRpcError({ message: "Unauthorized: please sign in.", code: "42501" }),
  });

  assert.equal(entry.errorClass, "authentication");
  assert.equal(entry.schemaDrift, null);
  assert.equal(entry.errorCode, "42501");
});

test("a missing function still logs the migration to apply and its remedy", () => {
  const entry = buildRankDiagnosticEntry({
    route: "/rank",
    step: "getRankChallengeOverview",
    backend: "supabase",
    error: createRankRpcError({
      message: "Could not find the function public.rpc_get_rank_challenges_readonly() in the schema cache",
      code: "PGRST202",
    }),
  });

  assert.equal(entry.errorClass, "schema_missing");
  assert.deepEqual(entry.schemaDrift, {
    requiredMigration: "20260101000029",
    runbook: "docs/SUPABASE_MIGRATION_RUNBOOK.md",
    remedy: "apply_migration",
  });
});

test("the Next.js request-error entry keeps the classification and redacts everything else", () => {
  const entry = buildNextRequestErrorEntry(
    Object.assign(
      new Error("permission denied for function rpc_get_rank_overview for user@example.com"),
      { digest: "1304788683", code: "42501" },
    ),
    { path: "/rank?access_token=secret", method: "GET", headers: { cookie: "sb-auth-token=leak" } },
    { routerKind: "App Router", routePath: "/rank", routeType: "render" },
  );

  assert.equal(entry.errorClass, "permission_denied");
  assert.equal(entry.digest, "1304788683");
  assert.doesNotMatch(JSON.stringify(entry), /user@example\.com|access_token=secret|leak/);
});

test("redaction covers connection strings, tokens and cookies", () => {
  const redacted = redactSensitiveText(
    "postgresql://postgres:pw@db.internal:5432/app access_token=abc refresh_token=def " +
      "service_role_key=xyz apikey=123 set-cookie=sb-abc-auth-token=456",
  );

  assert.doesNotMatch(redacted, /pw@|abc|def|xyz|123|456/);
});
