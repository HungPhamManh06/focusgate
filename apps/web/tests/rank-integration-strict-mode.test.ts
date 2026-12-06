import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

/**
 * The hosted staging harness is the only place concurrency and the 0029
 * read-only contract are proven on a real PostgreSQL server. Its most important
 * property is negative: it must never exit green when it did not verify
 * anything. These tests pin that contract down without a database, so a future
 * refactor cannot quietly turn "NOT RUN" into a pass.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const harness = path.resolve(here, "../../../scripts/verify-rank-concurrency.mjs");
const workflowPath = path.resolve(
  here,
  "../../../.github/workflows/staging-rank-integration.yml",
);

function runHarness(env: Record<string, string>) {
  const base: NodeJS.ProcessEnv = { ...process.env };
  for (const key of [
    "SUPABASE_DB_URL",
    "RANK_INTEGRATION_DB_URL",
    "RANK_INTEGRATION_CONFIRM",
    "RANK_REQUIRE_COMPLETE",
  ]) {
    delete base[key];
  }

  const result = spawnSync(process.execPath, [harness], {
    env: { ...base, ...env },
    encoding: "utf8",
    timeout: 30_000,
  });

  return {
    status: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
}

test("local mode reports NOT RUN without a database and never claims PASS", () => {
  const { status, output } = runHarness({});

  assert.equal(status, 0);
  assert.match(output, /NOT RUN {2}rank concurrency verification/);
  assert.match(output, /this is not a PASS/);
  assert.doesNotMatch(output, /^PASS {2}/m);
});

test("strict hosted staging mode fails when the staging connection string is missing", () => {
  const { status, output } = runHarness({ RANK_REQUIRE_COMPLETE: "yes" });

  assert.equal(status, 1);
  assert.match(output, /NOT RUN {2}rank concurrency verification/);
  assert.match(output, /strict hosted staging mode requires an executed verification run/);
});

test("strict hosted staging mode fails when the run is not explicitly confirmed", () => {
  const { status, output } = runHarness({
    SUPABASE_DB_URL: "postgresql://u:p@127.0.0.1:1/postgres",
    RANK_REQUIRE_COMPLETE: "yes",
  });

  assert.equal(status, 1);
  assert.match(output, /RANK_INTEGRATION_CONFIRM=yes is required/);
});

test("the production project ref is refused in every mode and the credential is never printed", () => {
  const { status, output } = runHarness({
    SUPABASE_DB_URL:
      "postgresql://staging-user:do-not-print-me@db.staging.example.com:5432/postgres?project=dyfdeceiszmxozdqugon",
    RANK_INTEGRATION_CONFIRM: "yes",
  });

  assert.equal(status, 1);
  assert.match(output, /production Supabase project, not staging/);
  assert.doesNotMatch(output, /do-not-print-me/);
});

test("a production-looking host is refused without the known project ref", () => {
  const { status, output } = runHarness({
    SUPABASE_DB_URL: "postgresql://u:p@db.production.internal:5432/postgres",
    RANK_INTEGRATION_CONFIRM: "yes",
  });

  assert.equal(status, 1);
  assert.match(output, /looks like production/);
});

test("an unreachable staging database fails cleanly instead of exiting zero", () => {
  const { status, output } = runHarness({
    SUPABASE_DB_URL: "postgresql://u:p@127.0.0.1:1/postgres",
    RANK_INTEGRATION_CONFIRM: "yes",
    RANK_REQUIRE_COMPLETE: "yes",
  });

  assert.equal(status, 1);
  assert.match(output, /could not connect to 127\.0\.0\.1\/postgres/);
  assert.doesNotMatch(output, /^\s+at /m);
});

test("the staging workflow is dispatch-only, staged, strict and secret-guarded", () => {
  const workflow = readFileSync(workflowPath, "utf8");

  assert.match(workflow, /^on:\n {2}workflow_dispatch:/m);
  assert.doesNotMatch(workflow, /^ {2}(push|pull_request):/m);
  assert.match(workflow, /environment: staging/);
  assert.match(workflow, /SUPABASE_ENV/);
  assert.match(workflow, /SUPABASE_DB_URL/);
  assert.match(workflow, /dyfdeceiszmxozdqugon/);
  assert.match(workflow, /RANK_INTEGRATION_CONFIRM: "yes"/);
  assert.match(workflow, /RANK_REQUIRE_COMPLETE: "yes"/);
  assert.doesNotMatch(workflow, /echo .*SUPABASE_DB_URL/);
});
