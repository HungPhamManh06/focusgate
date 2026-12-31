import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyLocalMigrations } from "../lib/db/migrations.ts";

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(process.cwd(), "lib", "db", "local", "bootstrap.sql");

const USER_ID = "a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1";

interface VictoryPayload {
  id: string;
  body: string;
  drawCount: number;
}

async function asUser<T>(db: PGlite, fn: () => Promise<T>): Promise<T> {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [USER_ID]);
  await db.exec("set role authenticated");
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

test("victory jar: a completed plan task becomes a jar note that can be drawn", async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(BOOTSTRAP_SQL, "utf8"));
    const applied = await applyLocalMigrations(db, MIGRATIONS_DIR);
    assert.equal(applied.applied.length, 57);

    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data)
       values ($1, 'jar-tasks@focusgate.local', '{"display_name":"Jar User"}'::jsonb)`,
      [USER_ID],
    );

    const taskId = await asUser(db, async () => {
      const res = await db.query<{ id: string }>(
        `insert into public.tasks (user_id, title, kind)
         values ($1, 'Học IELTS 25 phút', 'must_do')
         returning id`,
        [USER_ID],
      );
      return res.rows[0]!.id;
    });

    const planRes = await db.query<{ id: string }>(
      `insert into public.daily_plans (user_id, plan_date, status)
       values ($1, current_date, 'draft')
       returning id`,
      [USER_ID],
    );
    const planId = planRes.rows[0]!.id;

    const planTaskRes = await db.query<{ id: string }>(
      `insert into public.daily_plan_tasks (plan_id, task_id, user_id, kind)
       values ($1, $2, $3, 'must_do')
       returning id`,
      [planId, taskId, USER_ID],
    );
    const planTaskId = planTaskRes.rows[0]!.id;

    const listNotes = () =>
      asUser(db, async () => {
        const res = await db.query<{ res: { notes: VictoryPayload[] } }>(
          "select public.rpc_list_victory_notes() as res",
        );
        return res.rows[0]!.res.notes;
      });

    assert.equal((await listNotes()).length, 0, "jar starts empty");

    await asUser(db, async () => {
      await db.query(
        "update public.daily_plan_tasks set completed_at = now() where id = $1",
        [planTaskId],
      );
    });

    const afterComplete = await listNotes();
    assert.equal(afterComplete.length, 1, "completed task is saved in the jar");
    assert.equal(afterComplete[0]!.body, "✓ Học IELTS 25 phút");

    // Completing the same plan task again must not duplicate the entry.
    await asUser(db, async () => {
      await db.query(
        "update public.daily_plan_tasks set completed_at = null where id = $1",
        [planTaskId],
      );
      await db.query(
        "update public.daily_plan_tasks set completed_at = now() where id = $1",
        [planTaskId],
      );
    });
    assert.equal((await listNotes()).length, 1, "re-completion keeps one entry");

    const drawn = await asUser(db, async () => {
      const res = await db.query<{ res: VictoryPayload | null }>(
        "select public.rpc_draw_victory_note() as res",
      );
      return res.rows[0]!.res;
    });
    assert.ok(drawn, "the random draw can return the task");
    assert.equal(drawn!.body, "✓ Học IELTS 25 phút");
    assert.equal(drawn!.drawCount, 1);
  } finally {
    await db.close();
  }
});
