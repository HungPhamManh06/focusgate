import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  RANK_GUARDED_TABLES,
  RANK_TABLES,
  RANK_UNGUARDED_TABLES,
  rankExecuteGrantProblems,
  rankGuardProblems,
  rankInventoryProblems,
} from "../../../scripts/rank-schema-contract.mjs";

/**
 * The Rank schema contract is shared by `npm run db:verify` (PGlite) and the
 * hosted staging harness, so a drift between the migrations and the checks is
 * itself a failure. These tests pin the detection logic down: each case feeds
 * the audit a plausible broken schema and requires a named problem, which is
 * what stops "12 of 13 tables look fine" from reporting a pass.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const script = (name: string) => path.resolve(here, "../../../scripts", name);

const healthyRows = RANK_TABLES.map((relname) => ({ relname, relrowsecurity: true }));
const healthyGuards = RANK_GUARDED_TABLES.map((relname) => ({
  relname,
  write_mask: 28,
}));

test("the reviewed inventory is exactly the 13 rank tables from migrations 0022–0029", () => {
  assert.equal(RANK_TABLES.length, 13);
  assert.equal(new Set(RANK_TABLES).size, 13);
  assert.equal(RANK_GUARDED_TABLES.length, 12);
  assert.equal(new Set(RANK_GUARDED_TABLES).size, 12);

  const unguarded = RANK_TABLES.filter((table) => !RANK_GUARDED_TABLES.includes(table));
  assert.deepEqual(unguarded, ["rank_quest_templates"]);
  assert.deepEqual(
    RANK_UNGUARDED_TABLES.map((entry) => entry.table),
    unguarded,
  );

  for (const table of RANK_GUARDED_TABLES) {
    assert.ok(RANK_TABLES.includes(table), `${table} must also be a rank table`);
  }

  assert.equal(rankInventoryProblems(healthyRows).length, 0);
  assert.equal(rankGuardProblems(healthyGuards).length, 0);
});

test("a rank table with RLS disabled fails the inventory", () => {
  const problems = rankInventoryProblems(
    healthyRows.map((row) =>
      row.relname === "rank_profile_cosmetics" ? { ...row, relrowsecurity: false } : row,
    ),
  );

  assert.equal(problems.length, 1);
  assert.match(problems[0] ?? "", /rank_profile_cosmetics: row level security is disabled/);
});

test("a new rank table that was never reviewed fails the inventory", () => {
  const problems = rankInventoryProblems([
    ...healthyRows,
    { relname: "rank_streaks", relrowsecurity: true },
  ]);

  assert.equal(problems.length, 1);
  assert.match(problems[0] ?? "", /rank_streaks: rank table is not in the reviewed inventory/);
});

test("a missing rank table fails the inventory instead of shrinking the expected count", () => {
  const problems = rankInventoryProblems(
    healthyRows.filter((row) => row.relname !== "rank_boss_contributions"),
  );

  assert.equal(problems.length, 1);
  assert.match(problems[0] ?? "", /rank_boss_contributions: expected rank table is missing/);
});

test("a write guard that does not cover DELETE fails", () => {
  const problems = rankGuardProblems(
    healthyGuards.map((row) =>
      row.relname === "rank_xp_ledger" ? { ...row, write_mask: 20 } : row,
    ),
  );

  assert.equal(problems.length, 1);
  assert.match(problems[0] ?? "", /rank_xp_ledger: write mask 20/);
  assert.match(problems[0] ?? "", /INSERT\+UPDATE\+DELETE/);
});

test("a guarded table without any guard, or a guard on the catalog, fails", () => {
  const withoutGuard = rankGuardProblems(
    healthyGuards.filter((row) => row.relname !== "rank_user_unlocks"),
  );
  assert.match(withoutGuard.join("; "), /rank_user_unlocks: no write guard/);

  const guardOnCatalog = rankGuardProblems([
    ...healthyGuards,
    { relname: "rank_quest_templates", write_mask: 28 },
  ]);
  assert.match(guardOnCatalog.join("; "), /rank_quest_templates: unexpected write guard/);
});

test("client RPCs granted to anon or withheld from authenticated fail", () => {
  const base = { signature: "public.rpc_get_rank_overview()", present: true };
  assert.deepEqual(rankExecuteGrantProblems([{ ...base, authenticated: true, anon: false }], {
    apiRoleAllowed: true,
  }), []);

  const anonGranted = rankExecuteGrantProblems([{ ...base, authenticated: true, anon: true }], {
    apiRoleAllowed: true,
  });
  assert.match(anonGranted.join("; "), /anon=true \(must be false\)/);

  const withheld = rankExecuteGrantProblems([{ ...base, authenticated: false, anon: false }], {
    apiRoleAllowed: true,
  });
  assert.match(withheld.join("; "), /authenticated=false \(expected true\)/);
});

test("internal functions executable by an API role, or missing, fail", () => {
  const signature = "public.fn_rank_award_xp(uuid,text,integer,text,uuid,text,jsonb)";
  const exposed = rankExecuteGrantProblems(
    [{ signature, present: true, authenticated: true, anon: false }],
    { apiRoleAllowed: false },
  );
  assert.match(exposed.join("; "), /authenticated=true \(expected false\)/);

  const missing = rankExecuteGrantProblems(
    [{ signature, present: false, authenticated: false, anon: false }],
    { apiRoleAllowed: false },
  );
  assert.match(missing.join("; "), /missing/);
});

test("both verifiers use the shared contract and no longer accept a table count", () => {
  const harness = readFileSync(script("verify-rank-concurrency.mjs"), "utf8");
  const verifier = readFileSync(script("verify-db.mjs"), "utf8");

  for (const [name, source] of [
    ["harness", harness],
    ["verifier", verifier],
  ] as const) {
    assert.match(source, /from "\.\/rank-schema-contract\.mjs"/, `${name} imports the contract`);
    assert.match(source, /rankInventoryProblems\(/, `${name} uses the inventory audit`);
    assert.match(source, /rankGuardProblems\(/, `${name} uses the guard audit`);
    assert.match(source, /rankExecuteGrantProblems\(/, `${name} uses the grant audit`);
    assert.doesNotMatch(source, /\.length >= 12/, `${name} must not accept a table count`);
  }
});

test("the staging harness proves cosmetics isolation and contribution cleanup", () => {
  const harness = readFileSync(script("verify-rank-concurrency.mjs"), "utf8");

  assert.match(harness, /"rls: user A can read own rank cosmetics"/);
  assert.match(harness, /"rls: user A cannot read user B rank cosmetics"/);
  assert.match(harness, /fixture: user A and user B each own a rank cosmetic row/);
  assert.match(harness, /rank_profile_cosmetics restricts SELECT to auth\.uid\(\)/);
  assert.match(harness, /rank_quest_contributions where user_id = any/);
  assert.match(harness, /rank_boss_contributions where user_id = any/);
  assert.match(harness, /"cleanup: fixture deletion ran to completion"/);
});
