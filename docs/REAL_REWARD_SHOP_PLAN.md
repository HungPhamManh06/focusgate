# Plan — Đổi xu GateBuddy lấy món ngoài đời ("Real-Life Reward Shop")

Trạng thái: **xong Phase 1–5** (DB + web + Android + tài liệu). Hướng dẫn dùng/API: `docs/REAL_REWARD_SHOP.md`.

## 0. Cấu hình đã chốt

| Tham số | Giá trị | Ghi chú |
|---|---|---|
| Tỷ lệ quy đổi | **1 xu = 1đ** | snack 5.000đ = 5.000 xu; đổi được sang 1 xu = 2đ…20đ bằng `rpc_reward_shop_set_ratio` |
| Thời gian nguội | **không** | đổi xong là phiếu "đang chờ mua" ngay, xác nhận "đã mua" bất cứ lúc nào |
| Hạn mức tuần | **không** | chỉ chặn bởi số xu thật đang có |
| Bắt buộc focus hôm nay | **không** | chỉ cần đủ xu |

Muốn bật lại thời gian nguội / hạn mức sau này: thêm 1 migration nhỏ (cột `confirm_after`, `weekly_cap_coins`) — schema hiện tại cố tình không chứa cột cho tính năng đang tắt.

---

## 1. Mục tiêu

Biến xu GateBuddy thành cái van chặn chi tiêu vặt:

- Khai món ngoài đời + giá thật (`Snack Oishi — 5.000đ`).
- Muốn mua ⇒ phải **đổi bằng xu đã cày**: 1 xu = 1đ ⇒ cần 5.000 xu.
- Xu chỉ kiếm được bằng học/tập trung ⇒ mua bằng công sức, không bằng thẻ.
- Đổi xong có **biên lai**, huỷ được để **hoàn 100% xu**, mua rồi thì lưu kỷ niệm + thống kê.

**Không phải**: cổng thanh toán, ví điện tử, quy đổi ngược xu → tiền. Không có đồng nào chạy qua app; xu là "giấy phép", phiếu là biên lai (giữ đúng non-goal "coins stay virtual" của `COIN_WALLET_SYNC.md`).

---

## 2. Số liệu nền: 5.000 xu = bao nhiêu công sức?

Theo công thức đang chạy (`20260101000035_coin_wallet_rewards_sync.sql`):

| Nguồn | Xu | Giới hạn |
|---|---|---|
| Phiên focus xong | `clamp(phút × 2, 12…90)` | 25 phút ⇒ **50 xu** |
| Hoàn thành task | `10…180` (must_do 18, +3 ưu tiên cao, +4 nếu ≥45p, ×multiplier ≤3, +bonus ≤60) | ~20 xu/task |
| Rương ngày / sáng | 20→120 / 40 | 1 / 1 mỗi ngày |
| Quick play / micro-step / chống xao nhãng | 10 / 5 / 12 | 3 / 15 / 12 mỗi ngày |
| Boss / bounty | 50 / 45 | 2 / 2 mỗi ngày |
| Health / check-in / chill | 20 / 8 / 8 | 1 / 1 / 3 |
| Rương loot | 15…180 | 15/ngày |
| Decor 3D (sink cũ) | −30…−140 | — |

Ngày "chăm" thực tế **≈ 300–500 xu** ⇒ snack 5.000đ ≈ **10–17 ngày** cày đều. Nếu thấy quá lâu, hạ khắt khe bằng `rpc_reward_shop_set_ratio(2)` (1 xu = 2đ ⇒ cần 2.500 xu).

---

## 3. Đã triển khai — Phase 1 (DB)

File: `supabase/migrations/20260101000037_reward_shop.sql` (bạn dán vào Supabase SQL Editor, cả file trong 1 transaction).

**Bảng mới** (RLS: chỉ `select` dòng của mình; ghi qua RPC `security definer`):

- `reward_shop_settings` — `coins_per_vnd` (1…20, mặc định 1).
- `reward_shop_items` — `title`, `emoji`, `category` (`snack|drink|fun|item|other`), `price_vnd` (1…20.000.000), `archived`; tối đa 60 món active.
- `reward_redemptions` — snapshot `title/emoji/category/price_vnd` + `coins_charged`, `status` `open|bought|cancelled`, `bought_at`, `cancelled_at`, `cancel_reason`, `idempotency_key` (unique theo user).

**Sổ cái**: thêm 2 reason `reward_redeem` (−xu) và `reward_refund` (+xu) vào `coin_ledger_reason_check` và vào allowlist của `rpc_coin_apply` (giữ nguyên khoá `for update` + idempotency dùng chung).

**RPC**:

| RPC | Việc |
|---|---|
| `rpc_reward_shop_get()` | `{ coinsPerVnd, balance, items[] (kèm `coins` đã quy đổi), openClaims[], recentClaims[], stats{coinsSpent, vndSpent, coinsThisMonth, boughtCount, cancelledCount} }` |
| `rpc_reward_shop_upsert_item(p_id, p_title, p_emoji, p_category, p_price_vnd)` | Thêm/sửa món (validate + cap 60) |
| `rpc_reward_shop_archive_item(p_id, p_archived)` | Ẩn/hiện, không xoá lịch sử |
| `rpc_reward_shop_set_ratio(p_coins_per_vnd)` | Đổi tỷ lệ (clamp 1…20) |
| `rpc_reward_shop_redeem(p_item_id, p_idempotency_key)` | `ceil(price_vnd / ratio)` xu, trừ qua `rpc_coin_apply`, tạo phiếu `open`; replay cùng key ⇒ không trừ 2 lần |
| `rpc_reward_shop_mark_bought(p_redemption_id)` | `open → bought` (idempotent) |
| `rpc_reward_shop_cancel(p_redemption_id, p_reason)` | `open → cancelled` + hoàn đúng `coins_charged` một lần (key `refund:<id>`); đã `bought` thì bị chặn |

**Đã kiểm chứng** (`scripts/verify-db.mjs`, 20 check mới — tổng **310 pass / 0 fail**):
tỷ lệ mặc định 1:1 · 5.000đ ⇒ 5.000 xu · giá 0 bị từ chối · client không chèn được vào catalog · thiếu xu ⇒ `insufficient_coins` · trừ đúng giá + ghi sổ cái · replay không trừ 2 lần · `bought` chặn huỷ · huỷ hoàn đúng 1 lần rồi thôi · tỷ lệ 2 ⇒ giá xu chia đôi và làm tròn lên · archive ẩn khỏi catalog nhưng giữ biên lai · RLS: tài khoản khác thấy shop rỗng.

Đồng thời `apps/web/tests/local-migrations.test.ts` được cập nhật danh sách migration (5 scenario + tổng 37).

---

## 4. Phase 2 — Tầng dữ liệu + engine (web) ✅

| File | Việc |
|---|---|
| `apps/web/lib/domain/reward-shop-engine.ts` (mới) | Hàm thuần: `coinsForPrice(priceVnd, coinsPerVnd)` (ceil, ≥1), `affordability`, `canMarkBought`, `canCancel`, `formatVnd`, `focusMinutesNeeded(coins)` (dùng 2 xu/phút) |
| `apps/web/lib/data/reward-shop.ts` (mới) | Song song `lib/data/coin-wallet.ts`: Supabase path (`rpc_reward_shop_*`) + PGlite path (`db.query`) |
| `apps/web/lib/actions/reward-shop.ts` (mới) | Server actions cho form trong phòng |
| `apps/web/app/api/agent/rewards/route.ts` + `{redeem,bought,cancel,items}/route.ts` (mới) | API cho Android, `isAuthorizedApiRequest`, `no-store` |
| `apps/web/tests/reward-shop-engine.test.ts` (mới) | Test engine (giá, làm tròn, afford, phút cần thêm) |

## 5. Phase 3 — UI web (phòng GateBuddy) ✅

- Tab thứ 7 `"rewards"` trong `apps/web/components/domain/gatebuddy-sanctuary-room.tsx`.
- `apps/web/components/domain/reward-shop/reward-shop-panel.tsx` — số xu, form thêm món, presets (🍿 snack 5k, 🧋 trà sữa 35k, 🎬 phim 90k…).
- `reward-shop-item-card.tsx` — giá VND → "= 5.000 xu", `Đổi được` / `Thiếu N xu (≈ M phút focus)`.
- `reward-claim-card.tsx` — phiếu `open`: "Đã mua rồi" / "Thôi, huỷ & hoàn xu".
- `reward-shop-insights.tsx` — tháng này đã đổi bao nhiêu xu/đồng, đã mua bao nhiêu món.
- Hiệu ứng: xu trừ ngay khi đổi (`−5.000 🪙`), cộng lại khi huỷ (`+5.000 🪙`), dùng lại `gate-sfx`/`LuckySfx` + confetti; song ngữ VI/EN.
- `/wallet`: thẻ tóm tắt + nhãn `reward_redeem` / `reward_refund` trong `wallet-ledger-list.tsx`.

## 6. Phase 4 — Android ✅

- `util/RewardShopEngine.kt` (thuần, có unit test) + `util/RewardShopClient.kt` (gọi `/api/agent/rewards*`, `applyServerCoins`).
- `ui/RewardShopSheet.kt` + nút mở trong phòng (`HomeScreen.kt` / `FocusSanctuaryOverlay.kt`).
- Test: 5.000đ × 1 ⇒ 5.000 xu; thiếu xu ⇒ null; huỷ hoàn đúng 1 lần.

## 7. Phase 5 — Đóng gói ✅

`docs/REAL_REWARD_SHOP.md` (API + ví dụ curl), cập nhật `COIN_WALLET_SYNC.md`, PR + CI xanh.

---

### Đã làm thực tế (ghi lại sau khi merge)

- Web: `lib/domain/reward-shop-engine.ts` (+7 test), `lib/data/reward-shop.ts`, `lib/actions/reward-shop.ts`,
  `app/api/agent/rewards/{route,items,redeem,claim}`, tab thứ 8 `"rewards"` trong
  `gatebuddy-sanctuary-room.tsx`, `components/domain/reward-shop/reward-shop-panel.tsx`,
  thẻ tóm tắt `app/(app)/wallet/real-reward-shop-card.tsx`.
- Android: `util/RewardShopEngine.kt` (+5 test JVM), `util/RewardShopClient.kt`, `ui/RewardShopSheet.kt`,
  nút mở trong khung xu của `HomeScreen.kt`.
- Tài liệu: `docs/REAL_REWARD_SHOP.md`, cập nhật `COIN_WALLET_SYNC.md`.

---

## 8. Rủi ro & cách chặn (đã có trong Phase 1)

| Rủi ro | Chặn |
|---|---|
| Đổi xong "quên" mua ⇒ ức chế | Huỷ trước khi bấm "đã mua" ⇒ hoàn 100% xu |
| Hoàn 2 lần / rửa xu | refund key `refund:<id>` + chỉ từ status `open` |
| Sửa local wallet để bơm xu | Xu tiêu theo số dư server; client không ghi được `reward_*` |
| CHECK reason cũ chặn reason mới | Nới constraint trong cùng transaction với RPC |
| Lạm phát xu làm van vô hiệu | `rpc_reward_shop_set_ratio` + (bật lại được) hạn mức tuần |

## 9. Việc bạn cần làm để bật Phase 1

1. Mở Supabase → **SQL Editor** → dán toàn bộ `supabase/migrations/20260101000037_reward_shop.sql` → Run.
2. (tuỳ chọn) kiểm tra: `select public.rpc_reward_shop_get();` phải trả `coinsPerVnd: 1`, `items: []`.
3. Xong: mở phòng GateBuddy → tab "Đổi thưởng ngoài đời", hoặc `/wallet` để xem thẻ tóm tắt.
