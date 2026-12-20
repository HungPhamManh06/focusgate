const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = process.cwd();

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "focusgate-registry-"));
try {
  const disk = fs.readdirSync(path.join(root, "supabase/migrations"))
    .filter((n) => /^\d+_.*\.sql$/.test(n))
    .sort();
  const missing = disk[disk.length - 1]; // 0040, the newest file

  // Reuse the real project and script, but remove the newest migration file
  // from a copy of the migrations folder and run the script there.
  const fakeRoot = path.join(tmp, "repo");
  fs.mkdirSync(path.join(fakeRoot, "supabase", "migrations"), { recursive: true });
  fs.mkdirSync(path.join(fakeRoot, "scripts"), { recursive: true });
  fs.cpSync(path.join(root, "scripts"), path.join(fakeRoot, "scripts"), { recursive: true });
  fs.cpSync(path.join(root, "supabase/migrations"), path.join(fakeRoot, "supabase/migrations"), { recursive: true });
  fs.rmSync(path.join(fakeRoot, "supabase/migrations", missing));

  // Let the script resolve @electric-sql/pglite from the real node_modules.
  fs.symlinkSync(path.join(root, "node_modules"), path.join(fakeRoot, "node_modules"), "dir");

  let output = "";
  let failed = false;
  try {
    output = execFileSync("node", ["scripts/verify-db.mjs"], {
      cwd: fakeRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    failed = true;
    output = String(error.stdout ?? "") + String(error.stderr ?? "");
  }

  const sawMissing = new RegExp(`(missing|extra): ${missing}`).test(output);
  const aborted = /Migration registry is out of date; aborting/.test(output);
  console.log("--- output ---");
  console.log(output.slice(-1500));
  console.log("--- end ---");
  console.log(JSON.stringify({
    missingFile: missing,
    exitedNonZero: failed,
    reportedMissingMigration: sawMissing,
    aborted: aborted,
    expectedPass: failed && sawMissing && aborted,
  }, null, 2));
  process.exit(failed && sawMissing && aborted ? 0 : 1);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}