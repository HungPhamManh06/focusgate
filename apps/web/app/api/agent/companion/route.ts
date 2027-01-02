import { getSupabaseContext, getSupabaseUserTimezone } from "@/lib/supabase/data-client";
import { getWorkspace } from "@/lib/data/workspace";
import { clock, empty } from "@/lib/domain/roadmap";
import { workload } from "@/lib/domain/companion-tools";
import { getAgentTodayPlan } from "@/lib/data/agent-plan";
import { z } from "zod";
import { gatebotClient, respond, gatebotError } from "@/lib/data/gatebot";
import { reminderFor, surfaces, type CompanionPrefs } from "@/lib/domain/companion";

const id = z.string().uuid();
const epoch = z.number().int().positive();
const hour = z.number().int().min(0).max(23);
const flag = z.boolean().optional();
const prefs = z
  .object({
    cloud: flag,
    sync: flag,
    learning: flag,
    showTask: flag,
    quietStart: hour.optional(),
    quietEnd: hour.optional(),
    disabled: z.array(z.enum(surfaces)).max(surfaces.length).optional(),
  })
  .strict();
const command = z.discriminatedUnion("op", [
  z.object({ op: z.literal("state") }),
  z.object({
    op: z.literal("prefs"),
    epoch,
    prefs,
    deleteHistory: flag,
    deleteMemories: flag,
  }),
  z.object({
    op: z.literal("thread"),
    epoch,
    id,
    title: z.string().trim().min(1).max(160).optional(),
    pinned: flag,
    remove: flag,
    deleteMemories: flag,
  }),
  z.object({
    op: z.literal("messages"),
    epoch,
    id,
    before: z.number().int().positive().optional(),
  }),
  z.object({
    op: z.literal("memory"),
    epoch,
    id: id.optional(),
    threadId: id.nullish(),
    text: z.string().trim().min(1).max(600).optional(),
    remove: flag,
  }),
  z.object({
    op: z.literal("search"),
    epoch,
    query: z.string().trim().max(160),
  }),
  z.object({
    op: z.literal("pulse"),
    clientId: z.string().min(1).max(128),
    activeAt: z.number().int().min(0).max(9e12),
    platform: z.enum(["web", "android"]),
    locale: z.enum(["vi", "en"]).default("vi"),
  }),
  z.object({
    op: z.literal("feedback"),
    id,
    choice: z.enum(["open", "later", "dismiss"]),
  }),
]);

export async function POST(request: Request) {
  const parsed = command.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return respond({ error: "Invalid request" }, 400);
  const input = parsed.data;
  if (input.op === "memory" && (input.remove ? !input.id : !input.text))
    return respond({ error: "Invalid memory" }, 400);
  try {
    const rpc = await gatebotClient(request);
    if (input.op === "pulse") {
      const { id, slot, prefs, epoch } = await rpc<{
        id?: string;
        slot: string;
        prefs: CompanionPrefs;
        epoch: number;
      }>(input);
      const vi = input.locale === "vi";
      const reminder = id ? { id, ...reminderFor(slot, vi) } : undefined;
      if (reminder && slot !== "evening") {
        const plan = await getAgentTodayPlan(request).catch(() => null);
        const ctx = await getSupabaseContext(request);
        const zone = ctx
          ? await getSupabaseUserTimezone(ctx.supabase, ctx.userId)
          : (await getWorkspace()).profile.timezone;
        const prompt = workload(plan?.plan?.tasks ?? [], clock(zone, empty).minute, vi);
        if (prompt) {
          reminder.text = prompt;
          reminder.prompt = prompt.includes("5")
            ? vi
              ? "Việc tiếp theo"
              : "Next task"
            : vi
              ? "Lập kế hoạch nhẹ hôm nay"
              : "Plan a lighter day";
        }
      }
      return respond({
        prefs,
        epoch,
        reminder,
      });
    }
    return respond(await rpc(input));
  } catch (error) {
    return gatebotError(error);
  }
}
