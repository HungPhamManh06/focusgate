import { NextResponse } from "next/server";
import { z } from "zod";
import {
  MotivationError,
  archiveMotivationItem,
  getMotivationStation,
  setMotivationPinned,
  upsertMotivationItem,
} from "@/lib/data/motivation";
import {
  MOTIVATION_KINDS,
  MOTIVATION_MAX_TAGS,
  MOTIVATION_PROVIDERS,
  MOTIVATION_TAG_MAX,
  MOTIVATION_TITLE_MAX,
  MOTIVATION_URL_MAX,
  MOTIVATION_NOTE_MAX,
} from "@/lib/domain/motivation-station";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const tagSchema = z.string().trim().min(1).max(MOTIVATION_TAG_MAX);

const bodySchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("upsert"),
    id: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(1).max(MOTIVATION_TITLE_MAX),
    url: z.string().trim().min(1).max(MOTIVATION_URL_MAX).nullable().optional(),
    storagePath: z.string().trim().min(1).max(260).nullable().optional(),
    kind: z.enum(MOTIVATION_KINDS).optional(),
    provider: z.enum(MOTIVATION_PROVIDERS).optional(),
    note: z.string().trim().max(MOTIVATION_NOTE_MAX).nullable().optional(),
    tags: z.array(tagSchema).max(MOTIVATION_MAX_TAGS).optional(),
    pinned: z.boolean().optional(),
  }),
  z.object({
    op: z.literal("archive"),
    id: z.string().uuid(),
    archived: z.boolean().optional(),
  }),
  z.object({
    op: z.literal("pin"),
    id: z.string().uuid(),
    pinned: z.boolean(),
  }),
]);

export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload", code: "invalid" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const input = parsed.data;
    if (input.op === "upsert") {
      const { snapshot, item } = await upsertMotivationItem(
        {
          id: input.id ?? null,
          title: input.title,
          url: input.url ?? null,
          storagePath: input.storagePath ?? null,
          kind: input.kind ?? null,
          provider: input.provider ?? null,
          note: input.note ?? null,
          tags: input.tags ?? [],
          pinned: input.pinned ?? null,
        },
        request,
      );
      return NextResponse.json({ item, snapshot }, { headers: NO_STORE_HEADERS });
    }

    if (input.op === "archive") {
      const snapshot = await archiveMotivationItem(input.id, input.archived ?? true, request);
      return NextResponse.json({ snapshot }, { headers: NO_STORE_HEADERS });
    }

    const snapshot = await setMotivationPinned(input.id, input.pinned, request);
    return NextResponse.json({ snapshot }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const code = error instanceof MotivationError ? error.code : "unknown";
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Motivation item request failed", code },
      { status: code === "unauthorized" ? 401 : 400, headers: NO_STORE_HEADERS },
    );
  }
}

/** Convenience read so Android can refresh a filtered list without `?q` typing. */
export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  try {
    return NextResponse.json(await getMotivationStation({}, request), { headers: NO_STORE_HEADERS });
  } catch (error) {
    const code = error instanceof MotivationError ? error.code : "unknown";
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Motivation request failed", code },
      { status: code === "unauthorized" ? 401 : 400, headers: NO_STORE_HEADERS },
    );
  }
}
