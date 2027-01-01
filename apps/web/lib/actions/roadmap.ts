"use server";
import { getSupabaseContext } from "@/lib/supabase/data-client";
import { withUser } from "@/lib/db";
import { empty, schema, type Board } from "@/lib/domain/roadmap";
import { listTasks } from "@/lib/data/tasks";
import { getWorkspace } from "@/lib/data/workspace";
import { z } from "zod";

export async function readRoadmap(known = -1) {
  const ctx = await getSupabaseContext();
  let row: { version: number; content: unknown } | undefined;
  if (ctx) {
    let query = ctx.supabase
      .from("roadmaps")
      .select("version,content")
      .eq("user_id", ctx.userId);
    if (known >= 0) query = query.neq("version", known);
    const { data, error } = await query.maybeSingle();
    if (error) throw Error(error.message);
    row = data ?? undefined;
  } else
    row = await withUser(
      async (db) =>
        (
          await db.query<{ version: number; content: unknown }>(
            "select version,content from public.roadmaps where user_id=auth.uid() and version<>$1",
            [known],
          )
        ).rows[0],
    );
  if (!row && known >= 0) return null;
  const board = row?.version ? schema.parse(row.content) : empty;
  const tasks = board.items.length
    ? (await listTasks())
        .filter((t) => board.items.some((i) => i.task === t.id))
        .map(
          ({
            id,
            title,
            status,
            completedAt,
            requiredFocusMinutes,
            estimatedMinutes,
            kind,
          }) => ({
            id,
            title,
            status,
            completedAt,
            requiredFocusMinutes,
            estimatedMinutes,
            kind,
          }),
        )
    : [];
  const ids = new Set(tasks.map((t) => t.id));
  return {
    version: row?.version ?? 0,
    board: {
      ...board,
      items: board.items.filter((i) => !i.task || ids.has(i.task)),
    },
    tasks,
  };
}
export async function saveRoadmap(
  owner: string,
  version: number,
  board: Board,
  create?: { id: string; title: string },
) {
  if ((await getWorkspace()).profile.id !== owner)
    throw Error("Account changed");
  const args = {
    p_version: z.number().int().nonnegative().parse(version),
    p_content: schema.parse(board),
    p_create: create ? z.string().uuid().parse(create.id) : null,
    p_title: create
      ? z.string().trim().min(1).max(160).parse(create.title)
      : null,
  };
  const ctx = await getSupabaseContext();
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("save_roadmap", args);
    if (error) throw Error(error.message);
    return Number(data);
  }
  return withUser(
    async (db) =>
      (
        await db.query<{ v: number }>(
          "select public.save_roadmap($1,$2::jsonb,$3,$4) v",
          [
            version,
            JSON.stringify(args.p_content),
            args.p_create,
            args.p_title,
          ],
        )
      ).rows[0]!.v,
  );
}
