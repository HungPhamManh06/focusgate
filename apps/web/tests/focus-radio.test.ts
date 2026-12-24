import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_RADIO_STATION_ID,
  RADIO_LAYER_THRESHOLDS_SECONDS,
  RADIO_STATIONS,
  buildDailyMotif,
  clampStationSelection,
  createSeededRandom,
  formatLocalDateKey,
  formatRadioCountdown,
  getActiveLayerIndex,
  getNextLayer,
  getNextLayerIndex,
  getSecondsToNextLayer,
  getStationUnlockMinutesRemaining,
  getUnlockedStations,
  hashString,
  isStationUnlocked,
  midiToFrequency,
} from "../lib/domain/focus-radio.ts";

describe("focus-radio helpers", () => {
  it("layer thresholds advance at 5/10/20 minutes", () => {
    assert.equal(getActiveLayerIndex(0), 0);
    assert.equal(getActiveLayerIndex(299), 0);
    assert.equal(getActiveLayerIndex(300), 1);
    assert.equal(getActiveLayerIndex(599), 1);
    assert.equal(getActiveLayerIndex(600), 2);
    assert.equal(getActiveLayerIndex(1199), 2);
    assert.equal(getActiveLayerIndex(1200), 3);
    assert.equal(getActiveLayerIndex(99999), 3);
  });

  it("next layer index and countdown", () => {
    assert.equal(getNextLayerIndex(0), 1);
    assert.equal(getNextLayerIndex(1200), null);
    assert.equal(getSecondsToNextLayer(0), 300);
    assert.equal(getSecondsToNextLayer(300), 300);
    assert.equal(getSecondsToNextLayer(1200), 0);
    assert.equal(formatRadioCountdown(65), "1:05");
    assert.equal(formatRadioCountdown(0), "0:00");
  });

  it("getNextLayer returns layer def for station", () => {
    const layer = getNextLayer(0, "rainy_hearth");
    assert.ok(layer);
    assert.equal(layer?.key, "melody");
  });

  it("station unlock by lifetime minutes", () => {
    assert.equal(isStationUnlocked("rainy_hearth", 0), true);
    assert.equal(isStationUnlocked("forest_dawn", 0), false);
    assert.equal(isStationUnlocked("forest_dawn", 60), true);
    assert.equal(isStationUnlocked("midnight_tide", 300), true);
    assert.equal(getStationUnlockMinutesRemaining("forest_dawn", 0), 60);
    assert.equal(getStationUnlockMinutesRemaining("forest_dawn", 60), 0);
    const unlocked = getUnlockedStations(0);
    assert.equal(unlocked.length, 1);
    assert.equal(unlocked[0]?.id, "rainy_hearth");
  });

  it("clampStationSelection falls back to default when locked", () => {
    assert.equal(clampStationSelection("midnight_tide", 0), DEFAULT_RADIO_STATION_ID);
    assert.equal(clampStationSelection("forest_dawn", 60), "forest_dawn");
    assert.equal(clampStationSelection("nope", 1000), DEFAULT_RADIO_STATION_ID);
    assert.equal(clampStationSelection(null, 1000), DEFAULT_RADIO_STATION_ID);
  });

  it("hashString and seeded random are deterministic", () => {
    assert.equal(hashString("abc"), hashString("abc"));
    const r1 = createSeededRandom(42);
    const r2 = createSeededRandom(42);
    const a = Array.from({ length: 5 }, () => r1());
    const b = Array.from({ length: 5 }, () => r2());
    assert.deepEqual(a, b);
    for (const v of a) {
      assert.ok(v >= 0 && v < 1);
    }
  });

  it("buildDailyMotif is deterministic per date+station", () => {
    const m1 = buildDailyMotif("2026-12-24", "rainy_hearth");
    const m2 = buildDailyMotif("2026-12-24", "rainy_hearth");
    assert.deepEqual(m1, m2);
    assert.equal(m1.dateKey, "2026-12-24");
    assert.equal(m1.stationId, "rainy_hearth");
    assert.equal(m1.motif.length, 8);
    assert.ok(m1.seedLabel.startsWith("#"));
    assert.ok(m1.tempoBpm >= 66 && m1.tempoBpm <= 82);
    assert.ok(m1.rootHz > 0);
  });

  it("different dates produce different motifs", () => {
    const a = buildDailyMotif("2026-12-24", "rainy_hearth");
    const b = buildDailyMotif("2026-12-25", "rainy_hearth");
    assert.notEqual(a.seed, b.seed);
  });

  it("different stations produce different motifs", () => {
    const a = buildDailyMotif("2026-12-24", "rainy_hearth");
    const b = buildDailyMotif("2026-12-24", "forest_dawn");
    assert.notEqual(a.scaleId, b.scaleId);
  });

  it("midiToFrequency", () => {
    assert.ok(Math.abs(midiToFrequency(69) - 440) < 1e-6);
  });

  it("formatLocalDateKey returns YYYY-MM-DD", () => {
    const d = new Date(2026, 11, 24);
    assert.equal(formatLocalDateKey(d), "2026-12-24");
  });

  it("stations count and default", () => {
    assert.equal(RADIO_STATIONS.length, 3);
    assert.equal(DEFAULT_RADIO_STATION_ID, "rainy_hearth");
    assert.equal(RADIO_LAYER_THRESHOLDS_SECONDS.length, 4);
  });
});