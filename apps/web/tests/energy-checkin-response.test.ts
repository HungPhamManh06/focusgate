import assert from "node:assert/strict";
import test from "node:test";

import {
  parseEnergyCheckinCoinResult,
  isValidCoinBalance,
  isValidCoinsEarned,
} from "../lib/domain/energy-checkin-response.ts";

test("energy check-in coin: valid reward with balance and coinsEarned", () => {
  const result = parseEnergyCheckinCoinResult({
    rewardApplied: true,
    coinsEarned: 8,
    balance: 42,
  });
  assert.equal(result.rewardApplied, true);
  assert.equal(result.coinsEarned, 8);
  assert.equal(result.balance, 42);
  assert.equal(result.hasValidBalance, true);
  assert.equal(result.hasValidCoins, true);
  assert.equal(result.shouldApplyAuthoritativeBalance, true);
  assert.equal(result.shouldRefetchWallet, false);
});

test("energy check-in coin: reward applied but missing coinsEarned", () => {
  const result = parseEnergyCheckinCoinResult({
    rewardApplied: true,
    balance: 42,
  });
  assert.equal(result.rewardApplied, true);
  assert.equal(result.coinsEarned, null);
  assert.equal(result.balance, 42);
  assert.equal(result.hasValidCoins, false);
});

test("energy check-in coin: reward not applied but balance changed", () => {
  const result = parseEnergyCheckinCoinResult({
    rewardApplied: false,
    coinsEarned: 0,
    balance: 42,
  });
  assert.equal(result.rewardApplied, false);
  assert.equal(result.balance, 42);
  assert.equal(result.shouldApplyAuthoritativeBalance, true);
});

test("energy check-in coin: missing balance triggers refetch", () => {
  const result = parseEnergyCheckinCoinResult({
    rewardApplied: true,
    coinsEarned: 8,
  });
  assert.equal(result.balance, null);
  assert.equal(result.hasValidBalance, false);
  assert.equal(result.shouldRefetchWallet, true);
  assert.equal(result.shouldApplyAuthoritativeBalance, false);
});

test("energy check-in coin: negative balance is invalid", () => {
  const result = parseEnergyCheckinCoinResult({
    rewardApplied: false,
    balance: -5,
  });
  assert.equal(result.balance, null);
  assert.equal(result.hasValidBalance, false);
  assert.equal(result.shouldRefetchWallet, true);
});

test("energy check-in coin: non-integer balance is invalid", () => {
  const result = parseEnergyCheckinCoinResult({
    rewardApplied: false,
    balance: 42.5,
  });
  assert.equal(result.balance, null);
  assert.equal(result.hasValidBalance, false);
});

test("energy check-in coin: non-finite balance is invalid", () => {
  for (const value of [NaN, Infinity, -Infinity]) {
    const result = parseEnergyCheckinCoinResult({
      rewardApplied: false,
      balance: value,
    });
    assert.equal(result.balance, null);
    assert.equal(result.hasValidBalance, false);
  }
});

test("energy check-in coin: negative coinsEarned is invalid", () => {
  const result = parseEnergyCheckinCoinResult({
    rewardApplied: true,
    coinsEarned: -3,
    balance: 42,
  });
  assert.equal(result.coinsEarned, null);
  assert.equal(result.hasValidCoins, false);
});

test("energy check-in coin: invalid coinsEarned types are rejected", () => {
  for (const value of ["8", null, undefined, NaN, Infinity, 8.2]) {
    const result = parseEnergyCheckinCoinResult({
      rewardApplied: true,
      coinsEarned: value,
      balance: 42,
    });
    assert.equal(result.coinsEarned, null, `value=${value}`);
    assert.equal(result.hasValidCoins, false, `value=${value}`);
  }
});

test("energy check-in coin: string balance is not coerced", () => {
  const result = parseEnergyCheckinCoinResult({
    rewardApplied: false,
    balance: "42",
  });
  assert.equal(result.balance, null);
  assert.equal(result.hasValidBalance, false);
});

test("energy check-in coin: error response does not sync or toast", () => {
  const result = parseEnergyCheckinCoinResult({
    error: "boom",
    rewardApplied: true,
    coinsEarned: 8,
    balance: 42,
  });
  assert.equal(result.hasError, true);
  assert.equal(result.rewardApplied, false);
  assert.equal(result.shouldApplyAuthoritativeBalance, false);
  assert.equal(result.shouldRefetchWallet, false);
});

test("energy check-in coin: validators agree", () => {
  assert.equal(isValidCoinBalance(10), true);
  assert.equal(isValidCoinBalance(10.5), false);
  assert.equal(isValidCoinBalance(-1), false);
  assert.equal(isValidCoinsEarned(8), true);
  assert.equal(isValidCoinsEarned(8.1), false);
});
