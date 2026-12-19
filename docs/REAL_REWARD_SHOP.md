# Đổi xu lấy món ngoài đời (Real-Life Reward Shop)

Trạng thái: **đã chạy** trên web (phòng GateBuddy + `/wallet`) và Android (sheet trong phòng).
Xu kiếm từ focus/task/chest được quy đổi thành món thật: gói snack 5.000đ ⇒ **5.000 xu** ở tỷ lệ
mặc định 1 xu = 1đ. Ví xu vẫn là một số dư server duy nhất dùng chung cho web, WebView và app Android.

- Schema + RPC: `supabase/migrations/20260101000037_reward_shop.sql`
- Kế hoạch gốc & lý do thiết kế: `docs/REAL_REWARD_SHOP_PLAN.md`
- Nền tảng ví xu: `COIN_WALLET_SYNC.md`

## 1. Bật tính năng (một lần)

1. Supabase → **SQL Editor** → dán **toàn bộ** `supabase/migrations/20260101000037_reward_shop.sql` → **Run**.
   File đã bọc trong `begin; … commit;`, chạy lại nhiều lần không hỏng dữ liệu.
2. Kiểm tra:

```sql
select public.rpc_reward_shop_get();
-- kỳ vọng: {"coinsPerVnd":1,"balance":<số xu của bạn>,"items":[],"openClaims":[], …}
```

Nếu chưa chạy migration, mọi nút trong shop báo lỗi và thẻ tóm tắt ở `/wallet` **tự ẩn**
(không làm hỏng trang), nên có thể deploy code trước rồi chạy SQL sau.

## 2. Luật tiền tệ (không thể lách từ client)

| Luật | Chi tiết |
|---|---|
| Tỷ lệ | `coins_per_vnd` clamp **1…20**; giá xu = `greatest(1, ceil(price_vnd / coins_per_vnd))` |
| Giá món | 1đ … 20.000.000đ; tối đa 60 món đang bật |
| Trừ xu | Xảy ra **ngay khi đổi**, qua `rpc_coin_apply` (cùng khoá `for update` với ví) |
| Phiếu (receipt) | `open` → `bought` hoặc `cancelled`; `open` khoá đúng `coins_charged` |
| Huỷ | Chỉ khi còn `open`; hoàn **100%** đúng **một lần** (key `refund:<redemption_id>`) |
| Đã mua | `bought` **không** huỷ/hoàn được |
| Idempotency | `redeem` nhận `idempotencyKey` do client sinh; replay cùng key ⇒ `applied: false`, không trừ lần 2 |
| Sổ cái | 2 reason mới: `reward_redeem` (−xu), `reward_refund` (+xu) — hiện trong `/wallet` |
| Cách ly dữ liệu | RLS: mỗi user chỉ `select` dòng của mình; client **không** ghi trực tiếp bảng nào |

Không có thời gian "chờ nguội", không có hạn mức tuần, không bắt buộc có phiên focus trong ngày:
chỉ cần đủ số dư thật.

## 3. Dùng trên web

- **Phòng GateBuddy** (`/`) → tab **"Đổi thưởng ngoài đời"**:
  số dư, đổi tỷ lệ, danh sách món kèm "Thiếu N xu (≈ M phút focus)", thêm/ẩn món,
  danh sách phiếu chờ mua với "Đã mua rồi" / "Huỷ & hoàn xu", dòng thống kê tháng.
  Mỗi lần đổi/huỷ có hiệu ứng `−N 🪙` / `+N 🪙`.
- **/wallet**: thẻ tóm tắt (số xu, xu đã đổi tháng này ≈ bao nhiêu đồng, số món đã mua,
  số phiếu chờ mua) + nút mở phòng. Nhãn `reward_redeem` / `reward_refund` nằm trong sổ cái.
- Song ngữ VI/EN theo locale của workspace.

## 4. API (Android, script, curl)

Tất cả route dưới `/api/agent/rewards*`, yêu cầu `Authorization: Bearer <access token>`
(cùng cơ chế với `/api/agent/coins`), trả `Cache-Control: no-store`, và trả snapshot mới nhất
sau mỗi thao tác để client không phải gọi thêm.

| Method | Đường dẫn | Body | Trả về |
|---|---|---|---|
| GET | `/api/agent/rewards` | — | snapshot |
| POST | `/api/agent/rewards/items` | `{op:"upsert", id?, title, emoji?, category?, priceVnd}` | snapshot |
| POST | `/api/agent/rewards/items` | `{op:"archive", id, archived?}` | snapshot |
| POST | `/api/agent/rewards/items` | `{op:"ratio", coinsPerVnd}` | snapshot |
| POST | `/api/agent/rewards/redeem` | `{itemId, idempotencyKey}` | `{balance, coinsCharged, applied, redemption, snapshot}` |
| POST | `/api/agent/rewards/claim` | `{op:"bought", redemptionId}` | `{applied, refunded?, claim, snapshot}` |
| POST | `/api/agent/rewards/claim` | `{op:"cancel", redemptionId, reason?}` | `{applied, refunded, claim, snapshot}` |

Snapshot:

```json
{
  "coinsPerVnd": 1,
  "balance": 5100,
  "version": 7,
  "items": [{ "id": "…", "title": "Snack Oishi", "emoji": "🍿", "category": "snack", "priceVnd": 5000, "coins": 5000 }],
  "openClaims": [{ "id": "…", "title": "Snack Oishi", "emoji": "🍿", "priceVnd": 5000, "coinsCharged": 5000, "status": "open", "createdAtMs": 1797691476255 }],
  "recentClaims": [],
  "stats": { "coinsSpent": 5000, "vndSpent": 5000, "coinsThisMonth": 5000, "boughtCount": 0, "cancelledCount": 0 }
}
```

Lỗi: `401 {error:"Unauthorized"}` khi thiếu/sai token; còn lại `400 {error, code}` với
`code ∈ invalid | invalid_price | item_not_found | redemption_not_found | insufficient_coins |
redemption_not_open | redemption_already_bought | too_many_items | unauthorized | unknown`.

```bash
BASE="https://<your-app-host>"
TOKEN="<access token>"

# 1) Xem shop
curl -s "$BASE/api/agent/rewards" -H "Authorization: Bearer $TOKEN"

# 2) Thêm món snack 5.000đ (⇒ 5.000 xu ở tỷ lệ 1:1)
curl -s -X POST "$BASE/api/agent/rewards/items" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"op":"upsert","title":"Snack Oishi","emoji":"🍿","category":"snack","priceVnd":5000}'

# 3) Đổi món (id lấy từ bước 2; key nên sinh mới mỗi lần, ví dụ UUID)
curl -s -X POST "$BASE/api/agent/rewards/redeem" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"itemId":"<uuid>","idempotencyKey":"reward-<uuid>-<uuid>"}'

# 4a) Đã mua thật ⇒ đóng phiếu
curl -s -X POST "$BASE/api/agent/rewards/claim" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"op":"bought","redemptionId":"<uuid>"}'

# 4b) Hoặc huỷ ⇒ hoàn đủ xu (chỉ một lần)
curl -s -X POST "$BASE/api/agent/rewards/claim" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"op":"cancel","redemptionId":"<uuid>","reason":"đổi ý"}'

# 5) (tuỳ chọn) siết tỷ lệ: 1 xu = 2đ ⇒ snack 5.000đ cần 2.500 xu
curl -s -X POST "$BASE/api/agent/rewards/items" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"op":"ratio","coinsPerVnd":2}'
```

## 5. Android

- `util/RewardShopEngine.kt` — toán thuần: `coinsForPrice`, `affordability`, `focusMinutesFor`
  (2 xu/phút), `coinsLockedInClaims`, `canCancel/canMarkBought`, `formatCoins/formatVnd`, presets.
- `util/RewardShopClient.kt` — gọi đúng 4 endpoint trên qua `PlanSyncManager.withValidToken`,
  trả `RewardShopSnapshot?`; offline/chưa đăng nhập ⇒ `null` + `lastSyncError`.
- `ui/RewardShopSheet.kt` — sheet trong phòng: số dư, đổi tỷ lệ, đổi món, thêm/ẩn món,
  phiếu chờ mua (Đã mua / Huỷ & hoàn xu), thống kê. Sau mỗi lần đổi, số dư server được ghi vào
  ví local (`AgentPreferences.setSanctuaryCoinsFromNative`) để badge trong phòng khớp ngay.
- Mở bằng nút **"🛍️ Đổi xu lấy món ngoài đời"** trong khung xu của `HomeScreen`.
- Test JVM: `RewardShopEngineTest` (5 test) — giá, làm tròn lên, thiếu bao nhiêu xu/phút,
  trạng thái phiếu, format, presets.

## 6. Kiểm chứng

| Lệnh | Kết quả |
|---|---|
| `npm run verify:all` | lint + typecheck + test + `db:verify` **310 pass / 0 fail** (20 check reward-shop) |
| `npm test -w @focusgate/web` | **361 pass / 0 fail** (7 test engine reward shop) |
| `npm run web:build` | build OK (`/wallet`, `/` render động) |
| Android `RewardShopEngineTest` | **5 pass / 0 fail** |

## 7. Xử lý sự cố

| Hiện tượng | Nguyên nhân | Cách sửa |
|---|---|---|
| Sheet Android báo "Không tải được cửa hàng thưởng" | Chưa đăng nhập, mất mạng, hoặc migration 0037 chưa chạy | Đăng nhập lại / chạy migration |
| Đổi món báo `insufficient_coins` | Số dư server thấp hơn giá xu | Focus thêm, hoặc hạ tỷ lệ `ratio` |
| Thẻ tóm tắt ở `/wallet` không hiện | Lỗi đọc shop (thường do migration chưa chạy) | Chạy migration rồi tải lại |
| `redemption_already_bought` khi huỷ | Phiếu đã đánh dấu "Đã mua" | Không hoàn được nữa — đúng thiết kế |
| Muốn món rẻ hơn nữa | Tỷ lệ 1 xu = 1đ là mặc định | Đặt `coinsPerVnd` 2…20, giá xu tự giảm |

## 8. Vì sao thiết kế này hạn chế tiêu vặt

- Muốn mua snack 5.000đ, bạn phải có **5.000 xu** — tức khoảng **10–17 ngày** focus đều
  (≈300–500 xu/ngày), nên món ăn vặt trở thành phần thưởng có giá, không phải phản xạ.
- Xu đã đổi nằm trong phiếu `open`; huỷ là hoàn đủ 100%, nên không có cảm giác "mất tiền oan".
- Ngược lại, đánh dấu "Đã mua rồi" là lúc bạn thật sự tiêu tiền ngoài đời — đó là điểm thoả mãn
  của vòng lặp: **focus → xu → món thật**.
