# LIFE RANK — XP economy audit

Status: **documentation only**. Phase 5 changes no cap, no season length and no
tier threshold. This file records a real balance problem found while adding
quest and boss rewards, and a concrete recommendation for the phase that is
allowed to retune the economy.

## 1. The arithmetic

The current rules (migration 0022, unchanged by 0023/0024):

| Rule | Value |
|---|---:|
| Season length | 30 local calendar days |
| Daily positive XP cap (`c_daily_cap`) | 120 XP |
| Season XP | `SUM(xp)` of the active season |

Therefore the maximum Season XP a perfect user can earn is:

```
120 XP/day × 30 days = 3,600 XP
```

## 2. Thresholds at audit time (before Phase 6)

From `apps/web/lib/domain/rank-config.ts` (`RANK_TIERS`), as shipped in
Phases 2–5. This is the input to the audit, not the live ladder:

| Tier | Season XP |
|---|---:|
| Iron | 0–299 |
| Bronze | 300–699 |
| Silver | 700–1199 |
| Gold | 1200–1799 |
| Platinum | 1800–2499 |
| Diamond | 2500–3299 |
| Master | 3300–4299 |
| Grandmaster | **4300+** |

The live ladder after Phase 6 is in §7.

## 3. Why Grandmaster was unreachable

The ladder is driven by **season** XP, and season XP is bounded by
`cap × season days`. With those values:

- theoretical maximum season XP: **3,600**
- Grandmaster entry: **4,300**
- Master entry: **3,300**, so the best possible season lands in Master

Grandmaster is therefore unreachable even for a user who hits the 120 XP cap
every single day of the season. It is not a "very hard tier" — it is
mathematically impossible. `apps/web/tests/rank-data.test.ts` proves the tier
renders correctly for a 4,300 XP balance, but no real season can produce it.

Two secondary consequences:

1. The gap between Master (3,300) and Grandmaster (4,300) is larger than the
   whole remaining allowance (3,600 − 3,300 = 300), so a "perfect" season ends
   at 3,600 with no visible path upward — the progress bar towards Master's next
   tier tops out at ~27%.
2. Quest and boss rewards (Phase 5) make the cap more competitive, not higher.
   They consume the same 120 XP/day; they do not add a second allowance.

## 4. Options

### Option A — lower the thresholds (recommended)

Retune `RANK_TIERS` so the top tier is reachable inside one perfect season, and
keep the cap and the season length as they are. A curve that preserves the
existing shape (roughly 1.9× per tier) while fitting 3,600:

| Tier | Season XP | Notes |
|---|---:|---|
| Iron | 0–199 | first session of the season |
| Bronze | 200–449 | ~2 good days |
| Silver | 450–849 | ~1 week |
| Gold | 850–1,399 | ~2 weeks |
| Platinum | 1,400–2,099 | ~3 weeks of solid play |
| Diamond | 2,100–2,699 | near-perfect fortnight |
| Master | 2,700–3,199 | near-perfect season |
| Grandmaster | 3,200+ | requires an almost-perfect season |

Only `rank-config.ts` needs to change: thresholds are never repeated in SQL, the
UI or the tests. This is the smallest, least risky fix and keeps the daily cap —
the anti-grind guard — authoritative.

### Option B — raise the daily cap

Raising the cap to ~145 XP/day (145 × 30 = 4,350) makes 4,300 reachable, but it
also raises the ceiling for every activity, weakens the "a day is a day"
protection, and lets a single very good day distort the ladder. It also changes
task/focus/quest balance that Phase 2–4 tuned and verified. Not recommended
without a dedicated economy pass.

### Option C — lengthen the season

A 37-day season (120 × 37 = 4,440) reaches 4,300, but it changes the competitive
rhythm (monthly reset), every documented "30 local days" invariant, and the
season boundary tests. It is the broadest change for the same outcome.

### Combination

Lowering the top thresholds slightly **and** keeping 30 days / 120 XP (Option A)
is the only option that fixes the problem without touching verified invariants.
It can be combined later with a small cap increase once real season data shows
which caps players actually hit.

## 5. What Phase 5 does about it

- Adds `docs/RANK_ECONOMY_AUDIT.md` (this file).
- Keeps the 120 XP cap, the 30-day season and every threshold unchanged.
- Routes **all** quest and boss rewards through `fn_rank_award_xp`, so they obey
  the cap, share one daily allowance and cannot be used to reach Grandmaster by
  another route.
- Surfaces the actual granted XP (which can be less than the configured reward)
  in the UI, so a capped payout is visible rather than hidden.

## 6. Recommendation (adopted in Phase 6)

Adopt **Option A** in the next phase that is allowed to touch balance: lower
`RANK_TIERS` so Grandmaster starts at roughly 3,200 XP, then re-run
`apps/web/tests/rank-engine.test.ts` and `npm run db:verify`. Nothing else in
the system needs to change — no migration, no cap change, no season-length
change, no client change.

## 7. Phase 6 outcome

Phase 6 shipped exactly that. The live ladder is:

| Tier | Season XP |
|---|---:|
| Iron | 0–199 |
| Bronze | 200–449 |
| Silver | 450–849 |
| Gold | 850–1,399 |
| Platinum | 1,400–2,099 |
| Diamond | 2,100–2,699 |
| Master | 2,700–3,199 |
| Grandmaster | **3,200+** |

- Only `apps/web/lib/domain/rank-config.ts` changed. No SQL function holds a
  threshold; the single duplicated number is each `rank_reached` achievement's
  `target`, and `apps/web/tests/rank-achievements.test.ts` fails if it drifts
  from `getRankTierConfig(tier).minXp`.
- The daily cap (120 XP), the 30-day season and every XP rule are untouched.
  Achievements add a new reward **source**, not a new allowance: their XP pays
  through `fn_rank_award_xp` and competes for the same daily cap.
- No ledger row was rewritten. Rank is derived at read time, so a user mid-season
  may see a different tier on the next page load; that is the intended effect of
  a balance change, not a data migration.
- Grandmaster now needs 3,200 of a possible 3,600 — an almost-perfect season —
  which keeps the top tier aspirational instead of impossible.

## 8. Phase 7 — XP that goes backwards

Phase 7 changes no parameter: cap 120, season 30 local days, task 15/10/5,
focus `floor(credited / 25) * 5`, boss 600 minutes / 150 XP, eight tiers as in §7.
It fixes one accounting bug that could make the ladder and the achievement
catalog disagree.

- **The cap is a cap on positive awards.** `fn_rank_award_xp` counts only rows
  with `xp > 0` for the day's allowance, so a refund does not hand back
  allowance; that is unchanged and intentional.
- **Rank totals are net.** `rpc_get_rank_overview` sums every ledger row,
  including negative `adjustment` rows. Achievement XP conditions now use the
  same net sum (`fn_rank_net_xp`) instead of gross positive XP, so a refunded
  ledger cannot show Platinum on `/rank` while unlocking Diamond.
- **The snapshot a user earns is permanent.** An achievement already unlocked
  keeps its record and its cosmetic even if the net total later falls below the
  target; nothing is revoked. The consequence is documented rather than hidden:
  a refund reduces the current tier, not the history of what was earned.
- **Cap safety is unchanged for every source.** Task, quest, boss, streak and
  achievement awards all pass through the same engine, in the same local day,
  and therefore share one 120 XP ceiling.

Regression coverage: `apps/web/tests/rank-achievements.test.ts` (`net XP:` tests),
`scripts/verify-db.mjs` (four net checks plus a structural check that the
evaluator no longer contains `l.xp > 0`), and
`apps/web/tests/rank-integration.test.ts` (cap and tier mapping against real SQL).
