import { historySchema, proposalSchema } from "@/lib/domain/companion-tools";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { runFocusGateAi } from "@/lib/data/ai-assistant-service";
import { gatebotClient, gatebotError, respond } from "@/lib/data/gatebot";
import type { CompanionPrefs } from "@/lib/domain/companion";

const uuid = z.string().uuid();
const schema = z.object({
  message: z.string().trim().min(1).max(800),
  shareContext: z.boolean().default(false),
  history: historySchema.optional(),
  proposal: proposalSchema.optional(),
  sourcePlatform: z.enum(["web", "windows", "android"]).default("web"),
  clientId: z.string().min(8).max(128).optional(),
  requestId: uuid.optional(),
  confirmationId: uuid.optional(),
  conversationId: uuid.nullish(),
  epoch: z.number().int().positive().optional(),
  locale: z.enum(["vi", "en"]).optional(),
  selectedTaskId: uuid.nullish(),
  privateMode: z.boolean().default(false),
  cloudOnce: z.boolean().default(false),
});
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return respond({ error: "Invalid GateBot request" }, 400);
  const {
    message,
    sourcePlatform,
    clientId,
    requestId,
    confirmationId,
    conversationId,
    epoch,
    locale,
    privateMode,
    cloudOnce,
    selectedTaskId,
  } = parsed.data;
  try {
    const rpc = await gatebotClient(request);
    // Never persist private prompts in the action queue. Re-parse the original command on confirmation.
    const binding = createHash("sha256")
      .update(JSON.stringify([message, privateMode, epoch, selectedTaskId, sourcePlatform, clientId]))
      .digest("hex");
    const threadId = privateMode ? undefined : conversationId;
    const begin = await rpc<{
      prefs: CompanionPrefs;
      epoch: number;
      confirmed: string | null;
      memories: string[];
    }>({
      op: "begin",
      id: requestId ?? randomUUID(),
      threadId,
      privateMode,
      binding,
      confirmationId,
      epoch,
    });
    const sync = !privateMode && begin.prefs.sync && epoch === begin.epoch;
    const history =
      sync && threadId && !confirmationId
        ? (
            await rpc<{
              messages: { role: "user" | "assistant"; text: string }[];
            }>({
              op: "messages",
              id: threadId,
              epoch,
            })
          ).messages
            .slice(-8)
            .map(({ role, text }) => ({ role, text: text.slice(0, 800) }))
        : (parsed.data.history ?? []);
    const {
      confirmKey,
      pendingConfirmation: legacy,
      ...result
    } = await runFocusGateAi(message, request, {
      history,
      shareContext: !privateMode && parsed.data.shareContext,
      proposal: begin.confirmed ? parsed.data.proposal : undefined,
      sourcePlatform,
      clientId,
      locale,
      selectedTaskId: selectedTaskId ?? undefined,
      privateMode,
      confirmed: begin.confirmed ?? undefined,
      learning: !privateMode && begin.prefs.learning,
      cloud: privateMode ? cloudOnce : begin.prefs.cloud && epoch === begin.epoch,
      memories: begin.memories,
    });
    const ask = confirmKey
      ? await rpc<{ confirmationId: string }>({
          op: "ask",
          binding,
          confirmKey,
        })
      : {};
    let saved: { conversationId: string } | undefined;
    if (sync) {
      // Logging is secondary. A failed append must never cause an action to run twice.
      saved = await rpc<{ conversationId: string }>({
        op: "append",
        threadId,
        epoch,
        message,
        reply: result.reply,
      }).catch(() => undefined);
    }
    return respond({
      ...result,
      ...ask,
      ...saved,
      historySaved: Boolean(saved),
    });
  } catch (error) {
    return gatebotError(error, locale === "en");
  }
}
