import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildLoadDiagnosticEntry,
  classifyError,
  redactForLog,
  classifyLoadError,
  getSafeErrorMessage,
  createDiagnosticReference,
  isAuthenticationError,
  isSchemaMismatchError,
  isPermissionError,
  isNetworkError,
  isInvalidDataError,
  isUnexpectedError,
} from "../lib/domain/load-error.ts";

test("authentication error classification", () => {
  const error = Object.assign(new Error("Unauthorized: please sign in."), { code: "PGRST301", status: 401 });
  const result = classifyLoadError(error);
  assert.equal(result.category, "authentication");
  assert.equal(result.kind, "auth");
  assert.equal(isAuthenticationError(error), true);
  assert.equal(getSafeErrorMessage(error, "en"), "Your session is not available. Please sign in again.");
});

test("schema mismatch error classification", () => {
  const error = Object.assign(new Error('column focus_sessions.active_seconds does not exist'), { code: "42703" });
  const result = classifyLoadError(error);
  assert.equal(result.category, "schema_mismatch");
  assert.equal(isSchemaMismatchError(error), true);
});

test("permission/RLS error classification", () => {
  const error = Object.assign(new Error("permission denied for table focus_sessions"), { code: "42501", status: 403 });
  const result = classifyLoadError(error);
  assert.equal(result.category, "permission");
  assert.equal(isPermissionError(error), true);
});

test("network error classification", () => {
  const error = Object.assign(new Error("fetch failed"), { code: "ECONNRESET" });
  const result = classifyLoadError(error);
  assert.equal(result.category, "network");
  assert.equal(isNetworkError(error), true);
});

test("invalid data error classification", () => {
  const error = Object.assign(new Error("invalid input syntax for type uuid"), { code: "22P02", status: 400 });
  const result = classifyLoadError(error);
  assert.equal(result.category, "invalid_data");
  assert.equal(isInvalidDataError(error), true);
});

test("unknown error classification", () => {
  const error = new Error("something odd");
  const result = classifyLoadError(error);
  assert.equal(result.category, "unexpected");
  assert.equal(isUnexpectedError(error), true);
});

test("safe messages never include raw text", () => {
  const error = new Error("secret raw database message with user@example.com");
  const message = getSafeErrorMessage(error, "vi");
  assert.doesNotMatch(message, /secret raw|user@example.com/);
});

test("diagnostic reference reuses digest", () => {
  const error = Object.assign(new Error("boom"), { digest: "abc123" });
  assert.equal(createDiagnosticReference(error), "abc123");
});

test("PGRST200 classified as schema mismatch", () => {
  const error = Object.assign(new Error("Could not find a relationship in the schema cache"), { code: "PGRST200" });
  assert.equal(classifyLoadError(error).category, "schema_mismatch");
});

test("PGRST204 classified as schema mismatch", () => {
  const error = Object.assign(new Error("Could not find the column in the schema cache"), { code: "PGRST204" });
  assert.equal(classifyLoadError(error).category, "schema_mismatch");
});

test("stable diagnostic reference for one error occurrence", () => {
  const error = new Error("boom");
  const first = createDiagnosticReference(error);
  const second = createDiagnosticReference(error);
  assert.equal(first, second);
});

test("logging and displayed reference match", () => {
  const error = new Error("boom");
  const reference = createDiagnosticReference(error);
  const entry = buildLoadDiagnosticEntry({ route: "/", step: "core", error });
  assert.equal(entry.reference, reference);
});

test("new error occurrence can receive different reference", () => {
  const firstError = new Error("first");
  const secondError = new Error("second");
  const firstRef = createDiagnosticReference(firstError);
  const secondRef = createDiagnosticReference(secondError);
  assert.notEqual(firstRef, secondRef);
});

test("existing digest preserved", () => {
  const error = Object.assign(new Error("boom"), { digest: "digest-1" });
  assert.equal(createDiagnosticReference(error), "digest-1");
});

test("sensitive values are redacted", () => {
  const error = new Error("failed for user@example.com with Bearer secret-token");
  const entry = buildLoadDiagnosticEntry({ route: "/", step: "core", error });
  assert.doesNotMatch(JSON.stringify(entry), /user@example\.com|secret-token/);
});

test("redacts supabase keys and url credentials", () => {
  const message =
    "SUPABASE_SERVICE_ROLE_KEY=super-secret sb_secret_abcdef1234567890 https://user:pass@example.com/path?access_token=abc123";
  const redacted = redactForLog(message);
  assert.doesNotMatch(redacted, /super-secret|sb_secret_abcdef1234567890|abc123/);
  assert.doesNotMatch(redacted, /user:pass/);
  assert.doesNotMatch(redacted, /\buser\b.*\bpass\b/);
  assert.match(redacted, /\[REDACTED\]/);
});

test("frozen error keeps one diagnostic reference", () => {
  const error = Object.freeze(new Error("boom"));
  const first = createDiagnosticReference(error);
  const second = createDiagnosticReference(error);
  assert.equal(first, second);
});

test("long diagnostic message is truncated", () => {
  const error = new Error("x".repeat(1000));
  const entry = buildLoadDiagnosticEntry({ route: "/", step: "core", error });
  assert.ok(entry.message.length <= 520);
});

test("classifyError alias works", () => {
  const error = new Error("permission denied");
  assert.equal(classifyError(error).category, "permission");
});
