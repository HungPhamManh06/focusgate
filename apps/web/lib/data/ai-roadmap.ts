import "server-only";
import { withUser } from "@/lib/db";
import { getSupabaseContext, unwrapSupabase } from "@/lib/supabase/data-client";
import { empty, schema, place, type Board, type Item } from "@/lib/domain/roadmap";

type Row = { version: number; content: unknown };

// The browser's roadmap actions use cookies. Native calls need the request bearer.
export async function getAiRoadmap(request?: Request) {
  const ctx = await getSupabaseContext(request);
  let row: Row | null | undefined;
  if (ctx) {
    const result = await ctx.supabase.from("roadmaps").select("version,content")
      .eq("user_id", ctx.userId).maybeSingle();
    if (result.error) throw Error(result.error.message);
    row = result.data;
  } else {
    row = await withUser(async db => (await db.query<Row>(
      "select version,content from public.roadmaps where user_id=auth.uid()",
    )).rows[0]);
  }
  return { version: row?.version ?? 0, board: row?.version ? schema.parse(row.content) : empty };
}

export interface RoadEdit {
  date: string;
  slot: number;
  task?: string;
  title: string;
  steps?: string[];
  copyFrom?: string;
}

export function editedBoard(board: Board, changes: RoadEdit[]) {
  let items = board.items;
  for (const change of changes) {
    const { task, date, slot, title, copyFrom } = change;
    const existing = task ? items.find(i => i.task === task && i.date === date) : undefined;
    const source = copyFrom ? items.find(i => i.task === task && i.date === copyFrom) : undefined;
    const steps = [...(existing?.steps ?? source?.steps ?? [])];
    for (const text of change.steps ?? []) {
      if (!steps.some(s => s.text === text)) steps.push({ id: crypto.randomUUID(), text, done: false });
    }
    const row: Item = {
      id: existing?.id ?? crypto.randomUUID(), slot, date, steps,
      ...(task ? { task } : { draft: { id: crypto.randomUUID(), text: title, done: false } }),
    };
    items = place(items, row);
  }
  return schema.parse({ ...board, items });
}

export async function saveAiRoadmap(board: Board, version: number, request?: Request) {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const result = unwrapSupabase(await ctx.supabase.rpc("save_roadmap", {
      p_version: version, p_content: board, p_create: null, p_title: null,
    }));
    return Number(result) === version + 1;
  }
  return withUser(async db => {
    const res = await db.query<{ v: number }>(
      "select public.save_roadmap($1,$2::jsonb,null,null) v", [version, JSON.stringify(board)],
    );
    return res.rows[0]?.v === version + 1;
  });
}
