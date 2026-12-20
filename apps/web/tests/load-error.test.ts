import assert from "node:assert/strict";
import { test } from "node:test";
import {
  classifyError,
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

test("classifyError alias works", () => {
  const error = new Error("permission denied");
  assert.equal(classifyError(error).category, "permission");
});
