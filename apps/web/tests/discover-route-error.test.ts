import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { discoverRouteErrorCode } from "../lib/api/discover-route-error.ts";

describe("discover route error mapping", () => {
  it("maps data-layer tokens unchanged", () => {
    for (const token of [
      "invalid_unlock_kind",
      "invalid_unlock_date",
      "invalid_unlock_condition",
      "invalid_focus_target",
      "time_capsule_locked",
      "time_capsule_not_found",
      "invalid_victory_note_body",
      "victory_note_not_found",
    ]) {
      assert.equal(discoverRouteErrorCode(new Error(`rpc failed: ${token}`)), token);
    }
  });

  it("maps auth and unavailable errors", () => {
    assert.equal(discoverRouteErrorCode(new Error("not_authenticated")), "unauthorized");
    assert.equal(discoverRouteErrorCode(new Error("permission denied")), "unauthorized");
    assert.equal(
      discoverRouteErrorCode({ code: "42P01", message: "relation \"time_capsules\" does not exist" }),
      "discover_sync_unavailable",
    );
  });

  it("falls back to generic for unknown errors", () => {
    assert.equal(discoverRouteErrorCode(new Error("something else")), "generic");
    assert.equal(discoverRouteErrorCode(null), "generic");
  });
});
