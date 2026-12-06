import type { Instrumentation } from "next";
import { buildNextRequestErrorEntry } from "@/lib/data/rank-diagnostics";

/**
 * Next.js 15 server error observation hook.
 *
 * Captures unhandled Server Component render and request failures (including
 * anything thrown outside `loadRankWithDiagnostics()`), preserves error codes
 * and redacted stack traces, and omits all request headers/cookies/tokens.
 */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  console.error(JSON.stringify(buildNextRequestErrorEntry(error, request, context)));
};
