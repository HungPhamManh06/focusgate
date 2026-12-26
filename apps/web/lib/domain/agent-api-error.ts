/**
 * Shared error type for `/api/agent/*` routes so handlers can return the right
 * HTTP status (e.g. 404 for a missing/foreign task) instead of always 400.
 */
export class AgentApiError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "AgentApiError";
    this.status = status;
  }
}
