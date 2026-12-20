// Opt-in agent trace helper for Logmoth (server-side only).
// Reads LOGMOTH_INSTANCE_URL and LOGMOTH_INGEST_KEY from the runtime environment.
// Missing or invalid settings mean no work and no network calls.

export const LOGMOTH_NAMESPACE = "agent_traces";
export const LOGMOTH_BATCH_PATH = `/v1/ns/${LOGMOTH_NAMESPACE}/events:batch`;

const DEFAULT_BATCH_SIZE = 200;
const DEFAULT_BATCH_BYTES = 1024 * 1024;
const DEFAULT_FLUSH_INTERVAL_MS = 250;
const DEFAULT_MAX_QUEUE_EVENTS = 2000;
const DEFAULT_MAX_QUEUE_BYTES = 8 * 1024 * 1024;
const DEFAULT_MAX_ATTEMPTS = 4;
const DEFAULT_REQUEST_TIMEOUT_MS = 5000;
const DEFAULT_RETRY_BASE_MS = 200;
const DEFAULT_RETRY_MAX_MS = 30000;
const MAX_STEPS = 20;
const MAX_STEP_CHARS = 160;
const MAX_CONTENT_CHARS = 4000;
const MAX_IDEMPOTENCY_KEY_CHARS = 128;

const LOGMOTH_HOST_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.logmoth\.sh$/;

export interface AgentTraceInput {
  requestId: string;
  operation: string;
  status: string;
  durationMs: number;
  model?: string;
  steps?: string[];
  includeContent?: boolean;
  sanitizedContent?: { prompt: string; response: string };
}

export interface LogmothBatchReceipt {
  idempotencyKey: string;
  eventId: string;
  duplicate: boolean;
}

export interface LogmothFlushSummary {
  delivered: number;
  duplicates: number;
  failed: number;
  receipts: LogmothBatchReceipt[];
}

export interface LogmothTraceStats {
  queuedEvents: number;
  inFlightEvents: number;
  pendingBytes: number;
  deliveredEvents: number;
  duplicateEvents: number;
  failedEvents: number;
  droppedEvents: number;
  retryAttempts: number;
  rateLimitedResponses: number;
  rejectedBatches: number;
}

export interface LogmothTraceClient {
  enqueue(input: AgentTraceInput): void;
  flush(): Promise<LogmothFlushSummary>;
  close(): Promise<LogmothFlushSummary>;
  getStats(): LogmothTraceStats;
}

export interface LogmothTraceClientOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  randomUUID?: () => string;
  batchSize?: number;
  batchBytes?: number;
  flushIntervalMs?: number;
  maxQueueEvents?: number;
  maxQueueBytes?: number;
  maxAttempts?: number;
  requestTimeoutMs?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
}

interface ResolvedConfig {
  origin: string;
  ingestKey: string;
}

interface PreparedEvent {
  key: string;
  line: string;
  bytes: number;
}

interface QueueItem extends PreparedEvent {}

interface TraceEventRecord {
  ts: string;
  idempotency_key: string;
  attrs: Record<string, string | number>;
  payloads: { trace: Record<string, unknown> };
}

type BatchOutcome =
  | { kind: "accepted"; receipts: LogmothBatchReceipt[] }
  | { kind: "rejected"; reason: string }
  | { kind: "failed"; reason: string };

const textEncoder = new TextEncoder();

function byteLength(text: string): number {
  return textEncoder.encode(text).byteLength;
}

export function validateLogmothOrigin(raw: string | undefined | null): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.port) return null;
  if (url.pathname !== "/" && url.pathname !== "") return null;
  if (url.search || url.hash) return null;
  const host = url.hostname.toLowerCase();
  if (!LOGMOTH_HOST_PATTERN.test(host)) return null;
  return `https://${host}`;
}

function resolveConfig(env: Record<string, string | undefined>): ResolvedConfig | null {
  const origin = validateLogmothOrigin(env.LOGMOTH_INSTANCE_URL);
  const ingestKey = (env.LOGMOTH_INGEST_KEY ?? "").trim();
  if (!origin || !ingestKey) return null;
  return { origin, ingestKey };
}

function parseRetryAfter(value: string | null, now: Date): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const timestamp = Date.parse(trimmed);
  if (Number.isNaN(timestamp)) return null;
  return Math.max(0, timestamp - now.getTime());
}

function backoffDelay(
  attemptIndex: number,
  retryAfterMs: number | null,
  baseMs: number,
  maxMs: number,
): number {
  const cap = Math.min(maxMs, baseMs * 2 ** attemptIndex);
  const jitter = Math.random() * cap;
  if (retryAfterMs !== null) return Math.max(jitter, retryAfterMs);
  return jitter;
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function parseAcceptedBody(body: unknown, keys: string[]): LogmothBatchReceipt[] | null {
  if (!body || typeof body !== "object") return null;
  const record = body as { accepted?: unknown; events?: unknown };
  if (typeof record.accepted !== "number" || !Array.isArray(record.events)) return null;
  if (record.accepted !== keys.length || record.events.length !== keys.length) return null;
  const receipts: LogmothBatchReceipt[] = [];
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    const entry = record.events[index];
    if (key === undefined || !entry || typeof entry !== "object") return null;
    const eventId = (entry as { event_id?: unknown }).event_id;
    if (typeof eventId !== "string" || eventId.length === 0) return null;
    const duplicate = (entry as { duplicate?: unknown }).duplicate === true;
    receipts.push({ idempotencyKey: key, eventId, duplicate });
  }
  return receipts;
}

function emptyFlushSummary(): LogmothFlushSummary {
  return { delivered: 0, duplicates: 0, failed: 0, receipts: [] };
}

function unrefTimer(handle: ReturnType<typeof setTimeout>): void {
  const maybe = handle as unknown as { unref?: () => void };
  if (typeof maybe.unref === "function") maybe.unref();
}

export function createLogmothTraceClient(
  options: LogmothTraceClientOptions = {},
): LogmothTraceClient {
  const env = options.env ?? process.env;
  const fetchImpl: typeof fetch =
    options.fetchImpl ?? ((input, init) => fetch(input, init));
  const now = options.now ?? (() => new Date());
  const sleep =
    options.sleep ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ms);
        unrefTimer(timer);
      }));
  const randomUUID = options.randomUUID ?? (() => crypto.randomUUID());

  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
  const batchBytes = options.batchBytes ?? DEFAULT_BATCH_BYTES;
  const flushIntervalMs = options.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS;
  const maxQueueEvents = options.maxQueueEvents ?? DEFAULT_MAX_QUEUE_EVENTS;
  const maxQueueBytes = options.maxQueueBytes ?? DEFAULT_MAX_QUEUE_BYTES;
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const retryBaseMs = options.retryBaseMs ?? DEFAULT_RETRY_BASE_MS;
  const retryMaxMs = options.retryMaxMs ?? DEFAULT_RETRY_MAX_MS;

  const queue: QueueItem[] = [];
  let queuedBytes = 0;
  let inFlightBytes = 0;
  let inFlightCount = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;
  let flushChain: Promise<void> = Promise.resolve();

  const stats = {
    deliveredEvents: 0,
    duplicateEvents: 0,
    failedEvents: 0,
    droppedEvents: 0,
    retryAttempts: 0,
    rateLimitedResponses: 0,
    rejectedBatches: 0,
  };

  function prepareEvent(input: AgentTraceInput): PreparedEvent | null {
    const requestId = typeof input.requestId === "string" ? input.requestId.trim() : "";
    const operation = typeof input.operation === "string" ? input.operation.trim() : "";
    const status = typeof input.status === "string" ? input.status.trim() : "";
    if (!requestId || !operation || !status) return null;

    const steps = (input.steps ?? [])
      .filter((step) => typeof step === "string")
      .slice(0, MAX_STEPS)
      .map((step) => step.slice(0, MAX_STEP_CHARS));

    const trace: Record<string, unknown> = { steps };
    // Raw prompt and response are excluded by default. They are included only
    // when the caller explicitly opts in and passes reviewed, sanitized text.
    if (input.includeContent === true && input.sanitizedContent) {
      trace.prompt = String(input.sanitizedContent.prompt).slice(0, MAX_CONTENT_CHARS);
      trace.response = String(input.sanitizedContent.response).slice(0, MAX_CONTENT_CHARS);
    }

    const durationMs =
      typeof input.durationMs === "number" && Number.isFinite(input.durationMs)
        ? Math.max(0, Math.round(input.durationMs * 1000) / 1000)
        : 0;

    const attrs: Record<string, string | number> = {
      service: "focusgate",
      request_id: requestId.slice(0, 200),
      operation: operation.slice(0, 100),
      status: status.slice(0, 100),
      duration_ms: durationMs,
    };
    if (input.model) attrs.model = input.model.slice(0, 100);

    const key = `${requestId.slice(0, 64)}-${randomUUID()}`.slice(0, MAX_IDEMPOTENCY_KEY_CHARS);
    const event: TraceEventRecord = {
      ts: now().toISOString(),
      idempotency_key: key,
      attrs,
      payloads: { trace },
    };
    const line = JSON.stringify(event);
    return { key, line, bytes: byteLength(line) + 1 };
  }

  function scheduleFlush(): void {
    if (timer || closed) return;
    timer = setTimeout(() => {
      timer = null;
      void flush().catch(() => undefined);
    }, flushIntervalMs);
    unrefTimer(timer);
  }

  function enqueue(input: AgentTraceInput): void {
    try {
      const config = resolveConfig(env);
      if (!config) return;
      if (closed) {
        stats.droppedEvents += 1;
        return;
      }
      const prepared = prepareEvent(input);
      if (!prepared) {
        stats.droppedEvents += 1;
        return;
      }
      if (
        queue.length + inFlightCount >= maxQueueEvents ||
        queuedBytes + inFlightBytes + prepared.bytes > maxQueueBytes
      ) {
        stats.droppedEvents += 1;
        return;
      }
      queue.push(prepared);
      queuedBytes += prepared.bytes;
      if (queue.length >= batchSize || queuedBytes >= batchBytes) {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        void flush().catch(() => undefined);
      } else {
        scheduleFlush();
      }
    } catch {
      stats.droppedEvents += 1;
    }
  }

  function takeBatch(): QueueItem[] {
    const batch: QueueItem[] = [];
    let bytes = 0;
    while (queue.length > 0 && batch.length < batchSize) {
      const next = queue[0];
      if (!next) break;
      if (batch.length > 0 && bytes + next.bytes > batchBytes) break;
      queue.shift();
      queuedBytes -= next.bytes;
      bytes += next.bytes;
      batch.push(next);
    }
    return batch;
  }

  async function deliverBatch(
    config: ResolvedConfig,
    batch: QueueItem[],
    ndjson: string,
  ): Promise<BatchOutcome> {
    const keys = batch.map((item) => item.key);
    let lastReason = "unknown";
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (attempt > 0) stats.retryAttempts += 1;
      let retryDelayMs: number | null = null;
      let mayRetry = true;
      try {
        const response = await fetchImpl(`${config.origin}${LOGMOTH_BATCH_PATH}`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.ingestKey}`,
            "Content-Type": "application/x-ndjson",
          },
          body: ndjson,
          redirect: "manual",
          signal: AbortSignal.timeout(requestTimeoutMs),
        });

        if (response.status === 200) {
          let body: unknown = null;
          try {
            body = JSON.parse(await response.text());
          } catch {
            body = null;
          }
          const receipts = parseAcceptedBody(body, keys);
          if (receipts) return { kind: "accepted", receipts };
          lastReason = "malformed_success";
          retryDelayMs = backoffDelay(attempt, null, retryBaseMs, retryMaxMs);
        } else if (response.status === 429) {
          stats.rateLimitedResponses += 1;
          lastReason = "rate_limited";
          const retryAfterMs = parseRetryAfter(response.headers.get("retry-after"), now());
          retryDelayMs = backoffDelay(attempt, retryAfterMs, retryBaseMs, retryMaxMs);
        } else if (isRetryableStatus(response.status)) {
          lastReason = `http_${response.status}`;
          retryDelayMs = backoffDelay(attempt, null, retryBaseMs, retryMaxMs);
        } else {
          lastReason = response.status >= 300 && response.status < 400 ? "redirect_blocked" : `http_${response.status}`;
          mayRetry = false;
        }
      } catch {
        lastReason = "transport_error";
        retryDelayMs = backoffDelay(attempt, null, retryBaseMs, retryMaxMs);
      }

      if (!mayRetry) return { kind: "rejected", reason: lastReason };
      if (attempt + 1 >= maxAttempts) break;
      try {
        await sleep(retryDelayMs ?? backoffDelay(attempt, null, retryBaseMs, retryMaxMs));
      } catch {
        break;
      }
    }
    return { kind: "failed", reason: lastReason };
  }

  async function runFlush(): Promise<LogmothFlushSummary> {
    const summary = emptyFlushSummary();
    try {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      const config = resolveConfig(env);
      if (!config) return summary;

      while (queue.length > 0) {
        const batch = takeBatch();
        if (batch.length === 0) break;
        const batchBytesSent = batch.reduce((total, item) => total + item.bytes, 0);
        inFlightCount += batch.length;
        inFlightBytes += batchBytesSent;
        const ndjson = `${batch.map((item) => item.line).join("\n")}\n`;
        let outcome: BatchOutcome;
        try {
          outcome = await deliverBatch(config, batch, ndjson);
        } catch {
          outcome = { kind: "failed", reason: "unexpected_error" };
        } finally {
          inFlightCount -= batch.length;
          inFlightBytes -= batchBytesSent;
        }

        if (outcome.kind === "accepted") {
          stats.deliveredEvents += batch.length;
          const duplicates = outcome.receipts.filter((receipt) => receipt.duplicate).length;
          stats.duplicateEvents += duplicates;
          summary.delivered += batch.length;
          summary.duplicates += duplicates;
          for (const receipt of outcome.receipts) summary.receipts.push(receipt);
        } else {
          if (outcome.kind === "rejected") stats.rejectedBatches += 1;
          stats.failedEvents += batch.length;
          summary.failed += batch.length;
        }
      }
    } catch {
      // Isolate all failures from the request path.
    }
    return summary;
  }

  function flush(): Promise<LogmothFlushSummary> {
    const run = flushChain.then(() => runFlush());
    flushChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function close(): Promise<LogmothFlushSummary> {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    const summary = await flush();
    closed = true;
    return summary;
  }

  function getStats(): LogmothTraceStats {
    return {
      queuedEvents: queue.length + inFlightCount,
      inFlightEvents: inFlightCount,
      pendingBytes: queuedBytes + inFlightBytes,
      deliveredEvents: stats.deliveredEvents,
      duplicateEvents: stats.duplicateEvents,
      failedEvents: stats.failedEvents,
      droppedEvents: stats.droppedEvents,
      retryAttempts: stats.retryAttempts,
      rateLimitedResponses: stats.rateLimitedResponses,
      rejectedBatches: stats.rejectedBatches,
    };
  }

  return { enqueue, flush, close, getStats };
}

const defaultClient = createLogmothTraceClient();

export function recordAgentTrace(input: AgentTraceInput): void {
  defaultClient.enqueue(input);
}

export function flushLogmothTrace(): Promise<LogmothFlushSummary> {
  return defaultClient.flush();
}

export function closeLogmothTrace(): Promise<LogmothFlushSummary> {
  return defaultClient.close();
}

export function getLogmothTraceStats(): LogmothTraceStats {
  return defaultClient.getStats();
}