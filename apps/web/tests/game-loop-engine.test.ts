import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buyOrToggleDecor,
  canClaimDailyChest,
  claimDailyChest,
  classifyTaskStat,
  createDefaultGameLoopState,
  getComboTier,
  getGateBuddyStage,
  getHunterTitle,
  openLootCrate,
  recordGameAction,
  setActiveRoomTheme,
  startFlashBounty,
  syncDailyVisit,
  unlockSkillNode,
} from "../lib/domain/game-loop-engine.ts";

describe("game-loop-engine (v90.0)", () => {
  it("claims 7-day daily supply chest once per day and wraps cleanly after day 7", () => {
    let state = createDefaultGameLoopState();
    assert.equal(canClaimDailyChest(state, "2026-12-16"), true);

    const first = claimDailyChest(state, "2026-12-16");
    assert.ok(first.reward);
    assert.equal(first.reward.day, 1);
    assert.equal(first.state.coins, 45); // 25 default + 20 day 1
    assert.equal(first.state.chestDay, 2);
    assert.equal(canClaimDailyChest(first.state, "2026-12-16"), false);

    // Claiming twice same day is a no-op
    const duplicate = claimDailyChest(first.state, "2026-12-16");
    assert.equal(duplicate.reward, null);
    assert.equal(duplicate.state.coins, 45);

    // Day 7 wraps back to Day 1 and awards shield + XP buff
    state = { ...first.state, chestDay: 7, lastChestClaimIso: "2026-12-16" };
    const day7 = claimDailyChest(state, "2026-12-17");
    assert.equal(day7.reward?.day, 7);
    assert.equal(day7.state.chestDay, 1);
    assert.equal(day7.state.streakShields, 1);
    assert.equal(day7.state.xpBuffActive, true);
  });

  it("scales daily combo multipliers and triggers CRIT x2 when roll < 0.25", () => {
    const state = createDefaultGameLoopState();
    const hit1 = recordGameAction(state, "2026-12-16", 10, 0.5);
    assert.equal(hit1.isCrit, false);
    assert.equal(hit1.combo.count, 1);
    assert.equal(hit1.coinsEarned, 10);

    const hit2 = recordGameAction(hit1.state, "2026-12-16", 10, 0.1);
    assert.equal(hit2.isCrit, true);
    assert.equal(hit2.combo.count, 2);
    assert.equal(hit2.combo.multiplier, 1.15);
    assert.equal(hit2.coinsEarned, 23); // round(10 * 1.15 * 2)
  });

  it("activates Anti-Guilt Rested XP buff when returning after 2+ days away", () => {
    const prev = { ...createDefaultGameLoopState(), lastVisitIso: "2026-12-12" };
    const synced = syncDailyVisit(prev, "2026-12-16");
    assert.equal(synced.restedBuffActive, true);

    const action = recordGameAction(synced, "2026-12-16", 20, 0.8);
    assert.equal(action.usedRestedBuff, true);
    assert.equal(action.coinsEarned, 30); // 20 * 1.5 rested buff
    assert.equal(action.state.restedBuffActive, false);
  });

  it("evolves GateBuddy across 4 stages and buys/toggles Sanctuary Room decor", () => {
    assert.equal(getGateBuddyStage(0).level, 1);
    assert.equal(getGateBuddyStage(5).level, 2);
    assert.equal(getGateBuddyStage(15).level, 3);
    assert.equal(getGateBuddyStage(35).level, 4);
    assert.equal(getComboTier(5).multiplier, 2.0);

    const broke = buyOrToggleDecor({ ...createDefaultGameLoopState(), coins: 10 }, "bonsai");
    assert.equal(broke.status, "insufficient");

    const bought = buyOrToggleDecor({ ...createDefaultGameLoopState(), coins: 50 }, "bonsai");
    assert.equal(bought.status, "bought");
    assert.equal(bought.state.coins, 20);
    assert.deepEqual(bought.state.activeDecorIds, ["bonsai"]);

    const unequipped = buyOrToggleDecor(bought.state, "bonsai");
    assert.equal(unequipped.status, "unequipped");
    assert.deepEqual(unequipped.state.activeDecorIds, []);
  });

  it("classifies Solo Leveling 4 stats (INT/STR/WIS/CRE) and evolves Hunter Title", () => {
    assert.equal(classifyTaskStat("Tập tạ 30 phút ở gym"), "str");
    assert.equal(classifyTaskStat("Học lập trình TypeScript & IELTS"), "int");
    assert.equal(classifyTaskStat("Thiết kế UI dự án FocusGate"), "cre");
    assert.equal(classifyTaskStat("Dọn phòng & lên kế hoạch ngày"), "wis");

    const scholarTitle = getHunterTitle({ int: 40, str: 5, wis: 10, cre: 5 }, 6);
    assert.equal(scholarTitle.titleEn, "Shadow Scholar");
    const vanguardTitle = getHunterTitle({ int: 5, str: 45, wis: 10, cre: 5 }, 6);
    assert.equal(vanguardTitle.titleEn, "Iron Vanguard");
  });

  it("deals live Daily Boss damage, triggers Ultimate on Must-do, and drops Boss Crate on defeat", () => {
    let state = syncDailyVisit(createDefaultGameLoopState(), "2026-12-16");
    assert.ok(state.dailyBoss);
    const initialHp = state.dailyBoss.hp;

    // Ultimate strike on Must-do deals 1.65x damage
    const hit = recordGameAction(state, "2026-12-16", 20, 0.5, {
      taskTitle: "Học thuật toán",
      isMustDo: true,
      lootRoll: 0.99, // suppress random crate so we test deterministic boss drop next
    });
    assert.equal(hit.isUltimate, true);
    assert.equal(hit.statKey, "int");
    assert.equal(hit.state.dailyBoss?.hp, Math.max(0, initialHp - hit.bossDamage));

    // Drop HP low and finish the Boss
    const lowBossState = {
      ...hit.state,
      dailyBoss: { ...hit.state.dailyBoss!, hp: 50 },
    };
    const kill = recordGameAction(lowBossState, "2026-12-16", 15, 0.5, {
      taskTitle: "Tập tạ ngực",
      lootRoll: 0.99,
    });
    assert.equal(kill.bossDefeatedNow, true);
    assert.equal(kill.state.dailyBoss?.defeated, true);
    assert.equal(kill.state.bossesDefeated, 1);
    assert.equal(kill.state.unopenedCrates.length, 1);
    assert.ok(kill.earnedSp >= 1);
  });

  it("drops Loot Crates and opens them to grant coins and 3D-exclusive Relics", () => {
    const state = syncDailyVisit(createDefaultGameLoopState(), "2026-12-16");
    const res = recordGameAction(state, "2026-12-16", 15, 0.5, {
      taskTitle: "Code feature",
      lootRoll: 0.01, // guaranteed legendary drop (< 0.08 * 0.4)
    });
    assert.ok(res.droppedCrate);
    assert.equal(res.droppedCrate.rarity, "legendary");

    const opened = openLootCrate(res.state, res.droppedCrate.id, 0.2);
    assert.ok(opened.reward);
    assert.ok(opened.reward.coins >= 150);
    assert.ok(opened.reward.relic);
    assert.equal(opened.state.ownedRelicIds.includes(opened.reward.relic.id), true);
    assert.equal(opened.state.activeRelicIds.includes(opened.reward.relic.id), true);
  });

  it("activates & completes timed Flash Bounties and unlocks 3-Branch Skill Tree passives", () => {
    const now = 1_765_900_000_000;
    let state = syncDailyVisit(createDefaultGameLoopState(), "2026-12-16");
    state = startFlashBounty(state, "2026-12-16", now);
    assert.ok(state.flashBounty?.startedAtMs === now);

    // Complete required actions within countdown
    let completedBounty = false;
    const target = state.flashBounty!.targetActions;
    for (let i = 0; i < target; i++) {
      const r = recordGameAction(state, "2026-12-16", 10, 0.8, {
        taskTitle: "Study session",
        nowMs: now + 60_000 * (i + 1),
        lootRoll: 0.99,
      });
      state = r.state;
      if (r.flashBountyCompleted) completedBounty = true;
    }
    assert.equal(completedBounty, true);
    assert.equal(state.flashBounty?.completed, true);

    // Skill Tree unlocking + prerequisite enforcement + 3D theme unlock
    const lockedAttempt = unlockSkillNode(state, "lucky_hands");
    assert.equal(lockedAttempt.status, "locked");

    const unlockCyber = unlockSkillNode({ ...state, skillPoints: 2 }, "theme_cyberpunk");
    assert.equal(unlockCyber.status, "unlocked");
    assert.equal(unlockCyber.state.activeRoomTheme, "cyberpunk");
    assert.equal(setActiveRoomTheme(unlockCyber.state, "kyoto").activeRoomTheme, "cyberpunk");
  });
});
