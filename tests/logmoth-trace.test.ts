import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  createLogmothTraceClient,
  validateLogmothOrigin,
} from "../apps/web/lib/data/logmoth-trace.ts";
import type {
  AgentTraceInput,
  LogmothFlushSummary,
  LogmothTraceClientOptions,
} from "../apps/web/lib/data/logmoth-trace.ts";

const TEST_ORIGIN = "https://demo.logmoth.sh";
const TEST_INGEST_KEY = "test-ingest-key-not-a-secret";
const TEST_READ_KEY = "test-read-key-not-a-secret";

const LIVE_SAMPLE = {
  prompt: "FocusGate Logmoth live check: reply with a short greeting.",
  response: "Hello from the FocusGate Logmoth trace check.",
};
const LIVE_STEP = "send_fixed_sample";

interface CapturedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
}

interface FakeFetch {
  fetchImpl: typeof fetch;
  requests: CapturedRequest[];
}

interface TraceEventRecord {
  ts: string;
  idempotency_key: string;
  attrs: Record<string, unknown>;
  payloads: { trace: Record<string, unknown> };
}

interface TraceQueryCheck {
  ok: boolean;
  reason: string;
  matchedEventId: boolean;
  matchedRequestId: boolean;
  matchedTrace: boolean;
}

interface TraceQueryOptions {
  instanceUrl: string;
  readKey: string;
  requestId: string;
  expectedEventId: string;
  expectedTrace: Record<string, unknown>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function makeFakeFetch(
  handler: (request: CapturedRequest, callIndex: number) => Response | Promise<Response>,
): FakeFetch {
  const requests: CapturedRequest[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });
    const rawBody = init?.body;
    const body = typeof rawBody === "string" ? rawBody : "";
    const captured: CapturedRequest = { url, method: init?.method ?? "GET", headers, body };
    requests.push(captured);
    return handler(captured, requests.length - 1);
  }) as unknown as typeof fetch;
  return { fetchImpl, requests };
}

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function acceptedResponse(count: number, prefix: string): Response {
  return jsonResponse(200, {
    accepted: count,
    events: Array.from({ length: count }, (_, index) => ({
      event_id: `${prefix}-${index + 1}`,
      committed_at: "2026-12-18T00:00:01Z",
      duplicate: false,
    })),
  });
}

function parseNdjson(body: string): TraceEventRecord[] {
  return body
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as TraceEventRecord);
}

function sampleTrace(
  requestId: string,
  overrides: Partial<AgentTraceInput> = {},
): AgentTraceInput {
  return {
    requestId,
    operation: "ai.call_optional_llm",
    model: "test-model",
    status: "ok",
    durationMs: 12.5,
    steps: ["llm:request", "llm:ok"],
    ...overrides,
  };
}

function testClient(
  fetchImpl: typeof fetch,
  overrides: LogmothTraceClientOptions = {},
) {
  return createLogmothTraceClient({
    env: { LOGMOTH_INSTANCE_URL: TEST_ORIGIN, LOGMOTH_INGEST_KEY: TEST_INGEST_KEY },
    fetchImpl,
    flushIntervalMs: 60_000,
    sleep: async () => undefined,
    ...overrides,
  });
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
}

function traceMatches(actual: unknown, expected: Record<string, unknown>): boolean {
  if (!actual || typeof actual !== "object") return false;
  return stableJson(actual) === stableJson(expected);
}

async function queryTraceByRequestId(options: TraceQueryOptions): Promise<TraceQueryCheck> {
  const fail = (reason: string): TraceQueryCheck => ({
    ok: false,
    reason,
    matchedEventId: false,
    matchedRequestId: false,
    matchedTrace: false,
  });

  const origin = validateLogmothOrigin(options.instanceUrl);
  if (!origin) return fail("invalid_origin");
  if (!options.readKey) return fail("missing_read_key");

  const fetchImpl = options.fetchImpl ?? ((input: string | URL | Request, init?: RequestInit) => fetch(input, init));
  let response: Response;
  try {
    response = await fetchImpl(`${origin}/v1/ns/agent_traces/query`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.readKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        where: [{ attr: "request_id", eq: options.requestId }],
        include: { attrs: "*", payloads: ["trace"] },
        page_size: 5,
      }),
      redirect: "manual",
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
  } catch {
    return fail("transport_error");
  }
  if (response.status !== 200) return fail(`http_${response.status}`);

  let payload: unknown;
  try {
    payload = JSON.parse(await response.text());
  } catch {
    return fail("invalid_json");
  }
  const events = (payload as { events?: unknown }).events;
  if (!Array.isArray(events)) return fail("invalid_response");

  const match = events.find((item) => {
    if (!item || typeof item !== "object") return false;
    const event = item as { event_id?: unknown };
    return typeof event.event_id === "string" && event.event_id === options.expectedEventId;
  }) as
    | { event_id?: unknown; attrs?: Record<string, unknown>; payloads?: { trace?: unknown } }
    | undefined;

  if (!match) {
    return {
      ok: false,
      reason: "event_id_mismatch",
      matchedEventId: false,
      matchedRequestId: false,
      matchedTrace: false,
    };
  }

  const matchedRequestId = match.attrs?.request_id === options.requestId;
  const matchedTrace = traceMatches(match.payloads?.trace, options.expectedTrace);
  const ok = matchedRequestId && matchedTrace;
  return {
    ok,
    reason: ok ? "verified" : !matchedRequestId ? "request_id_mismatch" : "trace_mismatch",
    matchedEventId: true,
    matchedRequestId,
    matchedTrace,
  };
}

async function runLiveCheck(): Promise<number> {
  const instanceUrl = (process.env.LOGMOTH_INSTANCE_URL ?? "").trim();
  const ingestKey = (process.env.LOGMOTH_INGEST_KEY ?? "").trim();
  const origin = validateLogmothOrigin(instanceUrl);
  if (!origin) {
    console.error("LOGMOTH_INSTANCE_URL must be a valid https://<name>.logmoth.sh origin.");
    return 1;
  }
  if (!ingestKey) {
    console.error("LOGMOTH_INGEST_KEY is not set.");
    return 1;
  }

  const requestId = randomUUID();
  const steps = [LIVE_STEP];
  const client = createLogmothTraceClient({
    env: { LOGMOTH_INSTANCE_URL: origin, LOGMOTH_INGEST_KEY: ingestKey },
  });
  client.enqueue({
    requestId,
    operation: "logmoth.live_check",
    model: "none",
    status: "ok",
    durationMs: 1,
    steps,
    includeContent: true,
    sanitizedContent: LIVE_SAMPLE,
  });

  let summary: LogmothFlushSummary;
  try {
    summary = await client.close();
  } catch {
    console.error("Write check failed before a receipt was validated.");
    return 1;
  }

  const receipt = summary.receipts[0];
  if (summary.failed > 0 || summary.delivered !== 1 || !receipt) {
    console.error(`Write check failed: delivered=${summary.delivered} failed=${summary.failed}`);
    return 1;
  }

  console.log(`request_id: ${requestId}`);
  console.log(`event_id: ${receipt.eventId}`);
  console.log(`ingest_status: ${receipt.duplicate ? "accepted_duplicate" : "accepted"}`);

  const expectedTrace = { steps, prompt: LIVE_SAMPLE.prompt, response: LIVE_SAMPLE.response };
  const readKey = (process.env.LOGMOTH_READ_KEY ?? "").trim();
  if (readKey) {
    const check = await queryTraceByRequestId({
      instanceUrl: origin,
      readKey,
      requestId,
      expectedEventId: receipt.eventId,
      expectedTrace,
    });
    if (check.ok) {
      console.log("query_status: verified (event_id, request_id and payloads.trace match)");
      return 0;
    }
    console.error(`query_status: not_verified (${check.reason})`);
    return 1;
  }

  console.log("query_status: write-only until retrieved");
  console.log("LOGMOTH_READ_KEY is not set. Look up the trace in the Logmoth instance UI with:");
  console.log(`SELECT *, payloads.trace FROM agent_traces WHERE request_id = '${requestId}' LIMIT 5`);
  return 0;
}

if (process.argv.includes("--live")) {
  runLiveCheck()
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      console.error("Live check failed (unexpected error).");
      process.exitCode = 1;
    });
} else {
  test("logmoth trace: accepts only a single-label https logmoth.sh origin", () => {
    assert.equal(validateLogmothOrigin("https://demo.logmoth.sh"), "https://demo.logmoth.sh");
    assert.equal(validateLogmothOrigin("https://demo.logmoth.sh/"), "https://demo.logmoth.sh");
    assert.equal(validateLogmothOrigin("http://demo.logmoth.sh"), null);
    assert.equal(validateLogmothOrigin("https://a.b.logmoth.sh"), null);
    assert.equal(validateLogmothOrigin("https://example.com"), null);
    assert.equal(validateLogmothOrigin("https://user:pass@demo.logmoth.sh"), null);
    assert.equal(validateLogmothOrigin("https://demo.logmoth.sh:8443"), null);
    assert.equal(validateLogmothOrigin("https://demo.logmoth.sh/v1"), null);
  });

  test("logmoth trace: sends nothing without complete configuration", async () => {
    const envs: Array<Record<string, string | undefined>> = [
      {},
      { LOGMOTH_INSTANCE_URL: TEST_ORIGIN },
      { LOGMOTH_INGEST_KEY: TEST_INGEST_KEY },
      { LOGMOTH_INSTANCE_URL: "http://demo.logmoth.sh", LOGMOTH_INGEST_KEY: TEST_INGEST_KEY },
      { LOGMOTH_INSTANCE_URL: "https://example.com", LOGMOTH_INGEST_KEY: TEST_INGEST_KEY },
    ];
    for (const env of envs) {
      const fake = makeFakeFetch(() => {
        throw new Error("unexpected network call");
      });
      const client = testClient(fake.fetchImpl, { env });
      client.enqueue(sampleTrace(`req-${randomUUID()}`));
      const summary = await client.close();
      assert.equal(fake.requests.length, 0);
      assert.equal(summary.delivered, 0);
      assert.equal(summary.failed, 0);
    }
  });

  test("logmoth trace: batches two events with request_id, trace payload and distinct keys", async () => {
    const requestId = `req-${randomUUID()}`;
    const fake = makeFakeFetch(() => acceptedResponse(2, "evt-batch"));
    const client = testClient(fake.fetchImpl);

    client.enqueue(
      sampleTrace(requestId, {
        durationMs: 12.5,
        sanitizedContent: { prompt: "SENSITIVE_PROMPT_ALPHA", response: "SENSITIVE_RESPONSE_BETA" },
      }),
    );
    client.enqueue(
      sampleTrace(requestId, {
        durationMs: 7,
        steps: ["openai:request", "openai:ok"],
        sanitizedContent: { prompt: "SENSITIVE_PROMPT_GAMMA", response: "SENSITIVE_RESPONSE_DELTA" },
      }),
    );

    const summary = await client.flush();
    await client.close();

    assert.equal(fake.requests.length, 1);
    const request = fake.requests[0];
    assert.ok(request);
    assert.equal(request.method, "POST");
    assert.equal(request.url, `${TEST_ORIGIN}/v1/ns/agent_traces/events:batch`);
    assert.equal(request.headers["authorization"], `Bearer ${TEST_INGEST_KEY}`);
    assert.equal(request.headers["content-type"], "application/x-ndjson");

    const events = parseNdjson(request.body);
    assert.equal(events.length, 2);
    for (const event of events) {
      assert.match(event.ts, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/);
      assert.equal(event.attrs.request_id, requestId);
      assert.equal(event.attrs.operation, "ai.call_optional_llm");
      assert.equal(event.attrs.model, "test-model");
      assert.equal(typeof event.attrs.status, "string");
      assert.equal(typeof event.attrs.duration_ms, "number");
      assert.ok(Array.isArray(event.payloads.trace.steps));
      assert.equal(event.payloads.trace.prompt, undefined);
      assert.equal(event.payloads.trace.response, undefined);
    }
    assert.equal(events[0]?.attrs.duration_ms, 12.5);
    assert.equal(events[1]?.attrs.duration_ms, 7);
    assert.notEqual(events[0]?.idempotency_key, events[1]?.idempotency_key);
    assert.ok(!request.body.includes("SENSITIVE_PROMPT"));
    assert.ok(!request.body.includes("SENSITIVE_RESPONSE"));
    assert.ok(!request.body.includes(TEST_INGEST_KEY));

    assert.equal(summary.delivered, 2);
    assert.equal(summary.failed, 0);
    assert.equal(summary.receipts.length, 2);
    assert.equal(summary.receipts[0]?.eventId, "evt-batch-1");
    assert.equal(summary.receipts[1]?.eventId, "evt-batch-2");
  });

  test("logmoth trace: includes prompt and response only with explicit caller opt-in", async () => {
    const requestId = `req-${randomUUID()}`;
    const fake = makeFakeFetch(() => acceptedResponse(1, "evt-optin"));
    const client = testClient(fake.fetchImpl);

    client.enqueue(
      sampleTrace(requestId, {
        steps: ["llm:ok"],
        includeContent: true,
        sanitizedContent: { prompt: "sample prompt", response: "sample response" },
      }),
    );
    const summary = await client.flush();
    await client.close();

    assert.equal(summary.delivered, 1);
    const events = parseNdjson(fake.requests[0]?.body ?? "");
    assert.equal(events.length, 1);
    assert.deepEqual(events[0]?.payloads.trace, {
      steps: ["llm:ok"],
      prompt: "sample prompt",
      response: "sample response",
    });
  });

  test("logmoth trace: resends identical bytes on 429 and honors Retry-After", async () => {
    const requestId = `req-${randomUUID()}`;
    const sleeps: number[] = [];
    const fake = makeFakeFetch((_request, callIndex) => {
      if (callIndex === 0) {
        return new Response(JSON.stringify({ error: "rate limited" }), {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "1" },
        });
      }
      return acceptedResponse(2, "evt-retry");
    });
    const client = testClient(fake.fetchImpl, {
      sleep: async (ms: number) => {
        sleeps.push(ms);
      },
    });

    client.enqueue(sampleTrace(requestId, { steps: ["llm:request"] }));
    client.enqueue(sampleTrace(requestId, { steps: ["llm:ok"] }));
    const summary = await client.flush();
    await client.close();

    assert.equal(fake.requests.length, 2);
    assert.equal(fake.requests[0]?.url, `${TEST_ORIGIN}/v1/ns/agent_traces/events:batch`);
    assert.equal(fake.requests[0]?.body, fake.requests[1]?.body);
    assert.deepEqual(
      parseNdjson(fake.requests[0]?.body ?? "").map((event) => event.idempotency_key),
      parseNdjson(fake.requests[1]?.body ?? "").map((event) => event.idempotency_key),
    );
    assert.equal(sleeps.length, 1);
    assert.ok((sleeps[0] ?? 0) >= 1000);
    assert.equal(client.getStats().rateLimitedResponses, 1);
    assert.equal(summary.delivered, 2);
    assert.equal(summary.failed, 0);
  });

  test("logmoth trace: bounds retries and reports failed batches safely", async () => {
    const requestId = `req-${randomUUID()}`;
    const fake = makeFakeFetch(
      () => new Response(JSON.stringify({ error: "unavailable" }), { status: 503 }),
    );
    const client = testClient(fake.fetchImpl, { maxAttempts: 2 });

    client.enqueue(sampleTrace(requestId));
    const summary = await client.flush();
    await client.close();

    assert.equal(fake.requests.length, 2);
    assert.equal(fake.requests[0]?.body, fake.requests[1]?.body);
    assert.equal(summary.delivered, 0);
    assert.equal(summary.failed, 1);
    assert.equal(client.getStats().failedEvents, 1);
    assert.equal(client.getStats().retryAttempts, 1);
  });

  test("logmoth trace: bounded queue drops new events safely", async () => {
    const fake = makeFakeFetch(() => acceptedResponse(1, "evt-queue"));
    const client = testClient(fake.fetchImpl, { maxQueueEvents: 1 });

    client.enqueue(sampleTrace(`req-${randomUUID()}`));
    client.enqueue(sampleTrace(`req-${randomUUID()}`));
    assert.equal(client.getStats().droppedEvents, 1);
    const summary = await client.flush();
    await client.close();
    assert.equal(summary.delivered, 1);
  });

  test("logmoth trace: query verifies matching event identity with a separate read key", async () => {
    const requestId = `req-query-${randomUUID()}`;
    const expectedEventId = "evt-query-1";
    const expectedTrace = { steps: ["llm:ok"], prompt: "sample prompt", response: "sample response" };
    const fake = makeFakeFetch(() =>
      jsonResponse(200, {
        events: [
          {
            event_id: expectedEventId,
            ts: "2026-12-18T00:00:00Z",
            idempotency_key: "key-1",
            attrs: { request_id: requestId, service: "focusgate" },
            payloads: { trace: expectedTrace },
          },
        ],
        next_cursor: null,
      }),
    );

    const result = await queryTraceByRequestId({
      instanceUrl: TEST_ORIGIN,
      readKey: TEST_READ_KEY,
      requestId,
      expectedEventId,
      expectedTrace,
      fetchImpl: fake.fetchImpl,
    });

    assert.equal(result.ok, true);
    assert.equal(result.matchedEventId, true);
    assert.equal(result.matchedRequestId, true);
    assert.equal(result.matchedTrace, true);
    assert.equal(fake.requests.length, 1);
    const request = fake.requests[0];
    assert.ok(request);
    assert.equal(request.method, "POST");
    assert.equal(request.url, `${TEST_ORIGIN}/v1/ns/agent_traces/query`);
    assert.equal(request.headers["authorization"], `Bearer ${TEST_READ_KEY}`);
    assert.notEqual(request.headers["authorization"], `Bearer ${TEST_INGEST_KEY}`);
    assert.equal(request.headers["content-type"], "application/json");
    assert.deepEqual(JSON.parse(request.body), {
      where: [{ attr: "request_id", eq: requestId }],
      include: { attrs: "*", payloads: ["trace"] },
      page_size: 5,
    });
  });

  test("logmoth trace: query rejects mismatched event id, request_id or payload", async () => {
    const requestId = `req-query-${randomUUID()}`;
    const expectedEventId = "evt-query-1";
    const expectedTrace = { steps: ["llm:ok"], prompt: "sample prompt", response: "sample response" };

    const cases: Array<{
      name: string;
      event: Record<string, unknown>;
      expected: { matchedEventId: boolean; matchedRequestId: boolean; matchedTrace: boolean };
    }> = [
      {
        name: "wrong event id",
        event: {
          event_id: "evt-query-other",
          attrs: { request_id: requestId },
          payloads: { trace: expectedTrace },
        },
        expected: { matchedEventId: false, matchedRequestId: false, matchedTrace: false },
      },
      {
        name: "wrong request_id",
        event: {
          event_id: expectedEventId,
          attrs: { request_id: "req-other" },
          payloads: { trace: expectedTrace },
        },
        expected: { matchedEventId: true, matchedRequestId: false, matchedTrace: true },
      },
      {
        name: "wrong payload",
        event: {
          event_id: expectedEventId,
          attrs: { request_id: requestId },
          payloads: { trace: { ...expectedTrace, response: "different response" } },
        },
        expected: { matchedEventId: true, matchedRequestId: true, matchedTrace: false },
      },
    ];

    for (const entry of cases) {
      const fake = makeFakeFetch(() => jsonResponse(200, { events: [entry.event], next_cursor: null }));
      const result = await queryTraceByRequestId({
        instanceUrl: TEST_ORIGIN,
        readKey: TEST_READ_KEY,
        requestId,
        expectedEventId,
        expectedTrace,
        fetchImpl: fake.fetchImpl,
      });
      assert.equal(result.ok, false, entry.name);
      assert.equal(result.matchedEventId, entry.expected.matchedEventId, entry.name);
      assert.equal(result.matchedRequestId, entry.expected.matchedRequestId, entry.name);
      assert.equal(result.matchedTrace, entry.expected.matchedTrace, entry.name);
    }
  });
}