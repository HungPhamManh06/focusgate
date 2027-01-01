# Trạm Động Lực (Motivation Station) — kế hoạch triển khai

Tính năng mới: một nơi để bạn **lưu lại những video / ảnh / câu nói truyền cảm hứng** tìm được
(YouTube, TikTok, Facebook, Instagram, link ảnh…) và **mở lại xem khi cần**, thay vì để chúng trôi
mất trong feed. Đi kèm: trạm **tự nhắc** đúng lúc dễ mất động lực nhất — lúc mở phòng, lúc xong
một phiên focus, và lúc bạn định tiêu xu mua đồ vặt.

Trạng thái: **Phase 1 (DB) + Phase 2 (engine/data/API) + Phase 3 (UI web) + Phase 4 (Android) + Phase 6 (Storage server) xong** — Phase 5 (tài liệu cuối) chưa làm. Ngày lập: 2026-12-18.

---

## 0. Bốn quyết định đã chốt (bạn vừa chọn)

| Câu hỏi | Bạn chọn | Hệ quả kỹ thuật |
|---|---|---|
| Nội dung lưu kiểu gì | **Chỉ dán link** | Không cần Supabase Storage, không tạo bucket, không tốn 1 GB free tier. Dán URL YouTube/TikTok/FB/IG hoặc URL ảnh; app tự nhận loại và lấy thumbnail |
| Hạn mức upload (nếu sau này bật) | **Chỉ upload ảnh, video phải là link** | Schema chừa sẵn cột `storage_path` + `kind='image'`; phase upload ảnh (≤ 5 MB/ảnh, tổng ≤ 500 MB) làm sau, không phải sửa bảng lần nữa |
| Xem ở đâu | **Tab trong phòng GateBuddy + trang riêng `/motivation`** | 1 tab thứ 9 trong phòng + 1 trang thư viện có trong menu (desktop sidebar + mobile bottom nav) |
| Tự nhắc | **Ngẫu nhiên khi mở phòng + sau phiên focus + nút "Thèm mua gì đó?" trong Đổi thưởng ngoài đời** | Cần bảng `motivation_settings` để "1 thẻ/ngày" đồng bộ giữa máy tính và điện thoại, + hook vào `session-debrief-modal.tsx` và `reward-shop-panel.tsx` |

**Giới hạn của v1 (nói trước cho rõ):** "up ảnh" = **dán URL ảnh** (link trực tiếp tới file ảnh hoặc
trang ảnh). Muốn kéo ảnh từ thư viện điện thoại lên thì đó là **Phase 6 (tuỳ chọn)** — lúc đó mới cần
bucket `motivation-media` + policy, và đúng hạn mức bạn đã chọn (ảnh ≤ 5 MB, tổng ≤ 500 MB).

---

## 1. Vì sao tính năng này khớp với app

- Bạn đã có **vòng lặp kiếm/tiêu xu** (focus → xu → món thật). Trạm động lực là **phần "vì sao"**
  của vòng lặp đó: mỗi lần thèm mua đồ vặt, app đưa bạn xem lại thứ khiến bạn muốn tiết kiệm/focus.
- Nội dung do bạn tự chọn nên không phải feed vô hạn — mở ra là xem đúng thứ mình cần, không bị
  cuốn vào recommendation.
- Tận dụng hạ tầng đã có: ví xu, phòng GateBuddy, YouTube embed (đã chạy ổn định và không được làm
  hỏng nhạc nền), API `/api/agent/*` cho Android, cơ chế dual-mode Supabase/PGlite.

---

## 2. Phạm vi

### v1 (làm ngay trong 5 phase dưới đây)
- Lưu link video/ảnh + tiêu đề + "vì sao nó truyền cảm hứng cho tôi" (note) + tag + ghim.
- Tự nhận nguồn: YouTube / TikTok / Facebook / Instagram / ảnh trực tiếp / link khác.
- YouTube: **nhúng xem ngay trong app** + thumbnail thật.
- Nguồn khác: **thẻ thumbnail + nút "Mở trên TikTok/Facebook/…"** (không nhúng bằng script bên thứ ba
  — dễ vỡ, chậm, và TikTok/FB/IG chặn iframe trong nhiều trường hợp).
- Ảnh trực tiếp: hiển thị inline, bấm để xem lớn (lightbox).
- Tìm kiếm + lọc theo loại/tag, ghim lên đầu, đếm số lần xem, lưu món đã xem gần nhất.
- Thẻ nhắc động lực: 1 lần/ngày khi mở phòng, sau phiên focus, và nút trong shop.
- Song ngữ VI/EN, chạy cả web + Android (Android mở link bằng app ngoài, xem trong WebView).

### Không làm ở v1
- Upload file từ máy (Phase 6, tuỳ chọn).
- Chia sẻ công khai / bạn bè xem (mặc định **chỉ mình bạn**, RLS theo user).
- AI tóm tắt video, transcribe, hay xếp hạng tự động.
- Nhạc nền: **không đụng vào** `room-music-player.tsx` và iframe YouTube hiện có.

---

## 3. Dữ liệu — migration `20260101000052_motivation_station.sql`

Một file duy nhất, bọc `begin; … commit;`, bạn dán vào Supabase SQL Editor (giống 0037).

### Bảng

```sql
create table if not exists public.motivation_items (
    id            uuid primary key default gen_random_uuid(),
    user_id       uuid not null references public.profiles (id) on delete cascade,
    title         text not null check (char_length(btrim(title)) between 1 and 120),
    url           text not null check (url ~* '^https://' and char_length(url) <= 2048),
    kind          text not null check (kind in ('video', 'image', 'link')),
    provider      text not null default 'other'
                  check (provider in ('youtube', 'tiktok', 'facebook', 'instagram', 'other')),
    note          text check (note is null or char_length(note) <= 500),
    tags          text[] not null default '{}'::text[] check (cardinality(tags) <= 8),
    pinned        boolean not null default false,
    archived      boolean not null default false,
    view_count    integer not null default 0 check (view_count >= 0),
    last_viewed_at timestamptz,
    storage_path  text,                      -- để trống, dành cho Phase 6 (upload ảnh)
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    constraint motivation_items_unique_url unique (user_id, url)
);

create table if not exists public.motivation_settings (
    user_id            uuid primary key references public.profiles (id) on delete cascade,
    nudge_enabled      boolean not null default true,
    last_nudge_on      date,
    last_nudge_item_id uuid references public.motivation_items (id) on delete set null,
    updated_at         timestamptz not null default now()
);
```

Index: `(user_id, archived, pinned desc, created_at desc)` + `gin (tags)`.

RLS: `select` chỉ dòng của mình; **không** cấp `insert/update/delete` — mọi ghi qua RPC
`security definer` (đúng khuôn 0037). `url` chỉ nhận `https://` ngay ở tầng DB, nên link
`javascript:`/`data:` bị chặn hai lớp (DB + engine web).

### RPC

| RPC | Việc | Trả về |
|---|---|---|
| `rpc_motivation_get(p_kind text, p_tag text, p_query text)` | Danh sách + thống kê (lọc phía server) | `{items[], stats{total,videos,images,links,pinned,views,lastViewedAtMs,tags[]}}` |
| `rpc_motivation_upsert_item(p_id, p_title, p_url, p_kind, p_provider, p_note, p_tags, p_pinned)` | Thêm/sửa; validate; **cap 500 món active**; trùng URL ⇒ `duplicate_url` | item JSON |
| `rpc_motivation_archive_item(p_id, p_archived)` | Ẩn/hiện, không xoá lịch sử xem | item JSON |
| `rpc_motivation_set_pinned(p_id, p_pinned)` | Ghim/bỏ ghim | item JSON |
| `rpc_motivation_mark_viewed(p_id)` | `view_count + 1`, `last_viewed_at = now()` | `{viewCount, lastViewedAtMs}` |
| `rpc_motivation_random(p_kind text)` | 1 thẻ ngẫu nhiên trong catalog active | item JSON hoặc `null` |
| `rpc_motivation_nudge()` | 1 thẻ/ngày: nếu hôm nay đã nhắc ⇒ trả lại thẻ cũ + `shownToday: true` | `{item, shownToday}` |
| `rpc_motivation_set_nudge(p_enabled boolean)` | Bật/tắt nhắc | `{nudgeEnabled}` |

Item JSON dùng chung 1 hàm `rpc_motivation_item_json(r motivation_items)`:
`{id,title,url,kind,provider,note,tags,pinned,viewCount,lastViewedAtMs,createdAtMs}`.

---

## 4. Domain engine (web) — `apps/web/lib/domain/motivation-station.ts` (mới, thuần, có test)

Không import server, để Android port lại 1:1 và để unit test chạy nhanh.

| Hàm | Việc |
|---|---|
| `parseMotivationLink(raw)` | Chuẩn hoá URL: chỉ `https://`, bỏ tracking params (`utm_*`, `si`, `igshid`, `fbclid`), trả `{url, provider, kind, videoId?}`; ném lỗi có code `invalid_url` / `insecure_url` / `unsupported_provider` |
| `youtubeIdFrom(url)` | Tái dùng `parseYouTubeLink` trong `lib/domain/room-music-history.ts` (đã có test) |
| `tiktokIdFrom / instagramPath / facebookPath` | Nhận `tiktok.com/@x/video/123`, `instagram.com/reel/…`, `facebook.com/…/videos/…` (chỉ để đặt nhãn + nút mở) |
| `imageUrlFrom(url)` | Nhận link ảnh trực tiếp theo đuôi/`content-type` đoán: `.jpg .jpeg .png .webp .gif .avif`, host ảnh phổ biến (`i.imgur.com`, `i.ytimg.com`, `pbs.twimg.com`, `ggpht.com`) |
| `buildEmbedSrc(item)` | YouTube ⇒ `https://www.youtube.com/embed/<id>?rel=0&modestbranding=1`; loại khác ⇒ `null` (không nhúng) |
| `thumbnailFor(item)` | YouTube ⇒ `https://i.ytimg.com/vi/<id>/hqdefault.jpg`; ảnh ⇒ chính URL; còn lại ⇒ `null` |
| `normalizeTags(input)` | Trim, lowercase, bỏ rỗng, tối đa 8 tag × 20 ký tự |
| `validateMotivationInput(input)` | Tiêu đề 1–120, note ≤ 500, URL ≤ 2048, `kind`/`provider` hợp lệ — **cùng luật với DB** |
| `pickNudgeCard(items, seed)` | Chọn thẻ theo ngày (stable trong 1 ngày) để web/Android hiển thị giống nhau khi offline |
| `formatViewCount / formatRelativeVi` | `12 lượt xem`, `3 ngày trước` (vi-VN) |

**Test** (`apps/web/tests/motivation-station.test.ts`, ~10 test): YouTube mọi định dạng, youtu.be,
Shorts; TikTok/FB/IG nhận đúng provider; `javascript:` và `http://` bị chặn; URL ảnh; bỏ tracking
params; embed vs không embed; thumbnail; tag normalize; validate biên (120/500/2048); nudge ổn định
theo seed.

---

## 5. Tầng dữ liệu + actions + API

| File | Việc |
|---|---|
| `apps/web/lib/data/motivation.ts` (mới) | `MotivationError` + code (`unauthorized, invalid, insecure_url, duplicate_url, too_many_items, item_not_found, unknown`); mappers; `callRpc` dual-mode (**Supabase `supabase.rpc` / PGlite `db.query("select public.X(...) as result")`** — copy đúng khuôn `lib/data/reward-shop.ts`); `getMotivationStation`, `upsertMotivationItem`, `archiveMotivationItem`, `setMotivationPinned`, `markMotivationViewed`, `randomMotivation`, `motivationNudge`, `setMotivationNudge` |
| `apps/web/lib/actions/motivation.ts` (mới) | Server actions `motivationLoadAction / UpsertAction / ArchiveAction / PinAction / ViewedAction / RandomAction / NudgeAction / SetNudgeAction` → `{ok:true, snapshot}` hoặc `{ok:false,error,code}`, gọi `revalidateWorkspace()` khi cần |
| `apps/web/app/api/agent/motivation/route.ts` (mới) | `GET` snapshot (query `kind`, `tag`, `q`) — cho Android |
| `apps/web/app/api/agent/motivation/items/route.ts` (mới) | `POST {op:"upsert"|"archive"|"pin", …}` → snapshot |
| `apps/web/app/api/agent/motivation/view/route.ts` (mới) | `POST {itemId}` → `{viewCount, snapshot}` |
| `apps/web/app/api/agent/motivation/nudge/route.ts` (mới) | `GET` → `{item, shownToday}`; `POST {enabled}` → `{nudgeEnabled}` |

Tất cả route: `isAuthorizedApiRequest` + `zod` + `Cache-Control: no-store` + 401/400 `{error, code}`
(giống `/api/agent/rewards*`). Không có upload ⇒ không cần body lớn, không cần Storage.

---

## 6. UI web

### 6.1 Tab trong phòng GateBuddy
`components/domain/motivation-station/motivation-station-panel.tsx` (mới) + tab thứ 9 trong
`gatebuddy-sanctuary-room.tsx`:
- Icon `Sparkles`/`Flame`, nhãn VI "Trạm động lực" / EN "Motivation".
- Đầu panel: ô dán link + nút **"Lưu"** — dán xong tự nhận nguồn, tự điền tiêu đề gợi ý
  ("Video YouTube • abc123"), cho sửa; ô "Vì sao nó truyền cảm hứng cho tôi" (note), ô tag, nút ghim.
  Lỗi hiện tại chỗ: `Link phải là https://…`, `Link này đã lưu rồi`.
- Thẻ nội dung: thumbnail (YouTube/ảnh) hoặc khung chữ + emoji theo provider; bấm thẻ ⇒
  **YouTube phát ngay trong panel** (iframe 16:9, `loading="lazy"`), ảnh ⇒ lightbox, nguồn khác ⇒
  nút "Mở trên TikTok/Facebook/Instagram". Mỗi lần mở thật ⇒ gọi `mark_viewed`.
- Lọc: `Tất cả / Video / Ảnh / Ghim` + chip tag; ô tìm kiếm (debounce 300 ms).
- Nút **"🎲 Liều động lực"** lấy 1 thẻ ngẫu nhiên (đúng tinh thần "đang tụt thì bốc 1 thẻ").
- Nút **"+ Mở trang thư viện"** ⇒ `/motivation`.
- Không đụng `room-music-player.tsx`; panel chỉ render khi `activeTab === "motivation"` (giống các tab
  khác) nên nhạc nền vẫn chạy xuyên tab.

### 6.2 Trang `/motivation`
- `apps/web/app/(app)/motivation/page.tsx` (server, `force-dynamic`) — lấy `getV2Settings()` cho
  `isVi`, đọc snapshot qua `getMotivationStation()` (lỗi ⇒ render trạng thái rỗng, **không làm sập trang**).
- `components/domain/motivation-station/motivation-library-client.tsx` (mới): lưới thumbnail kiểu
  "bảng cảm hứng", tìm kiếm, lọc tag/loại, bấm mở **drawer chi tiết** (player YouTube / ảnh lớn /
  nút mở nguồn, note, tag, số lần xem, ghim, ẩn).
- `loading.tsx` theo khuôn `relax/loading.tsx`.
- Menu: thêm `{ href: "/motivation", icon: Flame, label: "Motivation", labelVi: "Trạm động lực" }`
  vào **`components/shell/nav-items.ts`** (sidebar + mobile nav + `sticky-scroll-header` dùng chung
  danh sách này, nên chỉ sửa 1 chỗ). Kiểm tra phím tắt `"G M"` trong `sidebar.tsx` (~dòng 252)
  không trùng.

### 6.3 Nhắc động lực (3 điểm chèn)
1. **Khi mở phòng** — `motivation-nudge-card.tsx` (mới), gắn ở đầu phòng GateBuddy, chỉ hiện 1 lần/ngày
   (server `rpc_motivation_nudge`, nên máy tính và điện thoại không nhắc trùng): thumbnail + tiêu đề
   + nút **"Xem 30 giây"** / **"Đổi thẻ"** / **"Ẩn hôm nay"**.
2. **Sau phiên focus** — thêm block nhỏ trong `components/domain/session-debrief-modal.tsx`: "Nghỉ 30
   giây với một thẻ động lực" + nút mở (dùng `rpc_motivation_random`, không giới hạn/ngày).
3. **Trong Đổi thưởng ngoài đời** — nút **"Thèm mua gì đó? Xem trạm trước đã"** trong
   `reward-shop-panel.tsx`; bấm ⇒ đóng shop, chuyển `activeTab` sang `"motivation"` và bốc 1 thẻ ngẫu
   nhiên. Đây là mắt nối trực tiếp giữa "chống tiêu vặt" và "động lực".

Nhắc có công tắc: `motivation_settings.nudge_enabled` + toggle trong tab (lưu server, đồng bộ 2 máy).

---

### Đã làm (Phase 1 + 6 server)

- `supabase/migrations/20260101000052_motivation_station.sql` — 2 bảng, RLS, 9 RPC, guard `storage` cho PGlite.
- `scripts/verify-db.mjs` — **+22 check** (tổng **332 pass / 0 fail** trên nền 51 migration của main).
- `apps/web/tests/local-migrations.test.ts` — 5 danh sách + tổng **52**.
- `apps/web/lib/domain/motivation-media.ts` + `tests/motivation-media.test.ts` — **5 test** hạn mức 5 MB / 500 MB, đường dẫn `<user_id>/…`, chỉ 5 định dạng ảnh.
- `apps/web/lib/data/motivation-storage.ts` — signed upload URL + signed download URL + delete, khoá theo thư mục của chính mình.
- `apps/web/app/api/agent/motivation/uploads/route.ts`, `app/api/agent/motivation/file/route.ts` — API cho web + Android (no-store, 401/400 `{error, code}`).

Còn lại của Phase 6: ~~nút upload trong UI~~ → **đã xong ở Phase 3** (`motivation-add-form.tsx` gọi 2 route trên).

### Đã làm (Phase 2)

- `apps/web/lib/domain/motivation-station.ts` — `parseMotivationLink` (bỏ tracking params, chỉ `https://`,
  chặn `javascript:`/`data:`/`file:`, nhận YouTube/TikTok/FB/IG/ảnh/khác; playlist YouTube vẫn lưu nhưng
  không nhúng), `buildMotivationEmbedSrc`, `motivationThumbnail`, `normalizeTags`, `validateMotivationInput`
  (khớp CHECK của 0052), `defaultTitleFor`, `pickNudgeCard` (hash + murmur finalizer để thẻ đổi theo ngày),
  `dayKeyFor`, `formatViewCount`, `formatLastViewed`, `summarizeStation`.
- `apps/web/tests/motivation-station.test.ts` — **9 test**.
- `apps/web/lib/data/motivation.ts` — `MotivationError` + 14 code, mappers, `callRpc` dual-mode
  (Supabase `rpc` / PGlite positional; tags truyền dạng literal `{a,b}` với cast `$7::text[]`),
  `getMotivationStation`, `upsertMotivationItem`, `archiveMotivationItem`, `setMotivationPinned`,
  `markMotivationViewed`, `randomMotivationItem`, `getMotivationNudge`, `setMotivationNudge`.
- `apps/web/lib/actions/motivation.ts` — 8 server action, validate trước khi gọi server (thông báo VI/EN).
- API: `GET /api/agent/motivation` (kind/tag/q), `POST /api/agent/motivation/items` (`upsert|archive|pin`),
  `POST /api/agent/motivation/view`, `GET|POST /api/agent/motivation/nudge` (no-store, 401/400 `{error, code}`).
- `apps/web/tests/motivation-station-db.test.ts` — **5 integration test** chạy migration thật trên PGlite:
  đúng câu SQL mà data layer phát ra (kể cả `text[]` literal), ghim lên đầu, view +1, random theo kind,
  nudge 1 thẻ/ngày, tắt nhắc, archive giữ lịch sử, RLS tài khoản khác rỗng.

### Đã làm (Phase 3 — UI web)

- `components/domain/motivation-station/motivation-card.tsx` — thẻ dùng chung cho tab + trang riêng:
  YouTube nhúng tại chỗ (bấm mới phát, mỗi lúc 1 video, **không** ẩn iframe bằng `display:none`),
  ảnh mở lightbox (`/api/agent/motivation/file` cho ảnh đã upload), link khác mở tab mới,
  ghim / lưu trữ / tag / lượt xem / lần xem cuối, `onViewed` bắn khi mở.
- `motivation-add-form.tsx` — dán link → parse tại máy (hiện nhà cung cấp + kind + thumbnail + lỗi
  `insecure_url`/`invalid_url` ngay), tiêu đề/ghi chú/tag/ghim; nút chọn ảnh dùng vé ký sẵn Phase 6
  (uploads → PUT → upsert `storagePath`), giới hạn JPG/PNG/WEBP/GIF/AVIF ≤ 5 MB.
- `motivation-station-panel.tsx` — tab thứ 9 của phòng: lọc kind + tag + tìm kiếm (debounce 300ms),
  🎲 Liều động lực, toggle nhắc 1 thẻ/ngày, link sang thư viện; nhạc nền phòng vẫn chạy vì
  `RoomMusicPlayer` giữ nguyên chỗ mount.
- `motivation-library-client.tsx` + `app/(app)/motivation/{page,loading}.tsx` — trang riêng (server đọc
  snapshot trước, client lọc lại qua action), có skeleton.
- `motivation-nudge-card.tsx` (đầu phòng, 1 thẻ/ngày từ `rpc_motivation_nudge`, "Ẩn hôm nay" chỉ ghi
  `localStorage` để không đốt thẻ server) + `motivation-break-card.tsx` (trong `session-debrief-modal.tsx`).
- `reward-shop-panel.tsx` — link "Thèm mua gì đó? → Xem lại vì sao bạn bắt đầu trước đã" → `/motivation`.
- `components/shell/nav-items.ts` — `/motivation` (icon `Flame`) ở nhóm Khám phá; test đếm mục mobile
  phụ 5 → 6.
- `apps/web/tests/motivation-station-ui.test.ts` — **8 test** khoá lại việc nối dây (tab phòng, nav,
  trang + skeleton, 3 điểm nhắc, luồng upload, không ẩn iframe, panel lọc qua server).
- Kết quả: `npm run verify:all` → **575 test pass / 0 fail**, `db:verify` **412 / 0**, typecheck sạch;
  `npm run web:build` OK (`/motivation` 3.75 kB).

### Đã làm (Phase 4 — Android)

- `util/MotivationStationEngine.kt` — engine thuần Kotlin song song với web: `parseLink` (chỉ `https://`,
  bỏ `utm_*`/`si`/`fbclid`/`feature`… rồi sort query, chặn `javascript:`/`data:`/`file:`, nhận YouTube
  `watch`/`youtu.be`/`shorts`/`embed`/`live`/playlist, TikTok, Facebook, Instagram `/p/` vs reel, host/đuôi ảnh),
  `embedUrl` (chỉ YouTube), `thumbnailFor`, `normalizeTags`, `validateInput` + `errorMessage` (cùng mã lỗi
  với web), `pickCardOfDay` (hash + murmur finalizer), `dayKey`, `formatViewCount`, `formatLastViewed`, `summarize`.
- `util/MotivationStationClient.kt` — gọi `GET /api/agent/motivation` (kind/tag/q), `POST /items`
  (upsert/pin/archive), `POST /view`, `GET|POST /nudge` qua `PlanSyncManager.withValidToken`; parser viết
  trên `FgJson` nên test được trên JVM (`parseStation`, `parseSnapshotWrapper`, `parseNudge`).
- `ui/MotivationStationSheet.kt` — sheet trong phòng (thẻ hôm nay, công tắc nhắc 1 thẻ/ngày, lọc kind,
  🎲 thẻ-theo-ngày, form dán link có preview nguồn, danh sách thẻ + Mở/Ghim/Ẩn + lượt xem).
- `ui/HomeScreen.kt` — nút "🔥 Trạm động lực (vì sao bạn bắt đầu)" dưới nút Đổi thưởng ngoài đời + host sheet.
- Test: `MotivationStationEngineTest` (**11**) + `MotivationStationClientTest` (**5**) chạy trên JVM
  (`./gradlew testPersonalDebugUnitTest` trong CI job "Android Unit Tests (JDK 17)").
- Không thêm dependency (không Coil/Media3): video mở bằng app YouTube/trình duyệt, ảnh dán URL.

---

## 7. Android

| File | Việc |
|---|---|
| `util/MotivationStationEngine.kt` (mới, thuần + unit test) | Cùng luật với web: `parseMotivationLink`, `providerOf`, `thumbnailFor`, `validateInput`, `normalizeTags`, `pickNudgeCard(items, dayKey)`, `formatViewCount` |
| `util/MotivationStationClient.kt` (mới) | Gọi 4 endpoint `/api/agent/motivation*` qua `PlanSyncManager.withValidToken` (khuôn `RewardShopClient`); parse JSON → `MotivationItem/MotivationSnapshot`; offline ⇒ `null` + `lastSyncError` |
| `ui/MotivationStationSheet.kt` (mới) | Sheet trong phòng: ô dán link + lưu, danh sách thẻ (emoji theo provider + tiêu đề + note + nhãn `YouTube/TikTok/…`), nút **mở** (YouTube mở WebView/`Intent.ACTION_VIEW`, nguồn khác mở app tương ứng), ghim, ẩn, nút "Liều động lực", toggle nhắc |
| `ui/HomeScreen.kt` (sửa) | Nút **"🔥 Trạm động lực"** cạnh nút Đổi thưởng ngoài đời + `ModalBottomSheet` |
| `app/src/test/.../MotivationStationEngineTest.kt` (mới) | ~5 test: nhận YouTube/TikTok/ảnh, chặn `http://` và `javascript:`, validate biên, thẻ ngẫu nhiên ổn định theo ngày |

**Quan trọng — không thêm dependency:** repo Android hiện **không** có Coil/ExoPlayer. Vì vậy v1
Android **không tải thumbnail native**: thẻ hiển thị emoji + provider, bấm là mở bằng WebView/Intent
(YouTube phát trong WebView, ảnh mở trong trình duyệt). Muốn thumbnail + player native thì đó là một
phase riêng (thêm Coil + Media3 — kèm rủi ro build).

---

## 8. Kiểm thử & CI (bắt buộc xanh mới merge)

| Lớp | Việc | Kỳ vọng |
|---|---|---|
| SQL | thêm block check "motivation station" (~12 check) vào cuối `scripts/verify-db.mjs`; thêm `20260101000052` vào danh sách `MIGRATIONS` | `npm run db:verify` **332 pass / 0 fail** (22 check motivation) |
| Migration count | `apps/web/tests/local-migrations.test.ts`: **5 danh sách, 51 → 52** | `npm test` xanh |
| Engine web | `tests/motivation-station.test.ts` (~10 test) | 366 pass |
| Android | `MotivationStationEngineTest` (~5 test) chạy trên JVM (kotlinc + runner) | 5 pass / 0 fail |
| Build | `npm run verify:all` (lint + typecheck + test + db:verify), `npm run web:build` | OK |
| CI GitHub | 3 job: Web & Database (PGlite), Android Unit Tests, Windows Agent | xanh hết mới `gh pr merge --squash` |

Check SQL tối thiểu: mặc định catalog rỗng · thêm 1 link YouTube ⇒ `kind=video, provider=youtube` ·
`http://` bị từ chối · `javascript:` bị từ chối · trùng URL ⇒ `duplicate_url` · tiêu đề 121 ký tự bị
từ chối · tag thứ 9 bị từ chối · ghim đẩy lên đầu · `mark_viewed` tăng đúng 1 · `random` chỉ trả món
active · `nudge` lần 2 trong ngày ⇒ `shownToday: true` và không đổi thẻ · ẩn 1 món ⇒ không còn trong
`random` · RLS: tài khoản khác không thấy món nào.

---

## 9. Chia phase & ước lượng

| Phase | Nội dung | File | Ước lượng |
|---|---|---|---|
| **1. DB** ✅ | `20260101000052_motivation_station.sql` (2 bảng, RLS, 8 RPC, item JSON) + 12 check `verify-db` + bump `local-migrations` 38 | 3 file (1 mới, 2 sửa) | ~30–40 phút |
| **2. Engine + data + API (web)** ✅ | engine thuần + 10 test, data layer dual-mode, server actions, 4 route API | 6 file mới + 1 test | ~50 phút |
| **3. UI web** | tab trong phòng, panel, trang `/motivation` + loading, nav item, thẻ nhắc (3 điểm chèn) | ~8 file (5 mới, 3 sửa) | ~60–70 phút |
| **4. Android** | engine + 5 test, client, sheet, nút trong `HomeScreen` | 4 file mới + 1 sửa | ~45 phút |
| **5. Đóng gói** | `docs/MOTIVATION_STATION.md` (dùng + API + curl), cập nhật `docs/PRD.md`/`ARCHITECTURE.md` nếu cần, PR + CI xanh + squash-merge | 2–3 file | ~25 phút |

Mỗi phase tự chạy `typecheck` + test liên quan trước khi sang phase sau; **không gộp phase 1–5 vào
một commit khổng lồ** (bài học PR #11: 1 PR nhưng commit rõ ràng, CI xanh từng bước).

---

## 10. Tiêu chí nghiệm thu (Definition of Done)

1. Dán `https://www.youtube.com/watch?v=…` ⇒ thẻ có thumbnail, bấm là phát ngay trong phòng.
2. Dán `https://www.tiktok.com/@x/video/123` ⇒ thẻ nhãn TikTok + nút "Mở trên TikTok" (không nhúng).
3. Dán URL ảnh `.jpg/.png/.webp` ⇒ hiện ảnh, bấm xem lớn.
4. Dán `http://…` hoặc `javascript:…` ⇒ bị chặn kèm thông báo tiếng Việt rõ ràng.
5. Dán lại đúng link đã lưu ⇒ báo "đã lưu rồi", không tạo bản trùng.
6. Ghim ⇒ luôn nằm đầu danh sách ở cả tab và trang `/motivation`.
7. Mở phòng lần đầu trong ngày ⇒ thấy 1 thẻ nhắc; F5 lại ⇒ không nhắc nữa; hôm sau ⇒ nhắc lại.
8. Xong phiên focus ⇒ thấy gợi ý 1 thẻ (không giới hạn/ngày).
9. Trong Đổi thưởng ngoài đời bấm "Thèm mua gì đó?" ⇒ mở trạm + bốc 1 thẻ.
10. Tắt công tắc nhắc ⇒ không còn hiện thẻ nào ở 3 điểm trên (đồng bộ cả web và Android).
11. Nhạc YouTube trong phòng **vẫn phát liên tục** khi mở/đóng tab Trạm động lực.
12. `/motivation` mở được từ menu desktop và mobile, tìm kiếm + lọc tag chạy.
13. Tài khoản khác đăng nhập không thấy món nào của bạn (RLS).
14. CI 3/3 xanh, `verify:all` + `web:build` OK.

---

## 11. Rủi ro & cách chặn

| Rủi ro | Chặn |
|---|---|
| Link chết / video bị xoá / chuyển private | Thẻ vẫn giữ tiêu đề + note + nút "Mở link gốc"; không xoá dữ liệu, chỉ báo "không tải được" mềm. Note chính là phần giá trị còn lại |
| Video cấm nhúng (YouTube chặn embed) | iframe báo lỗi ⇒ hiện nút "Mở trên YouTube"; dùng `describeYouTubeError` sẵn có |
| TikTok/FB/IG chặn iframe | **Không nhúng** — chỉ thẻ + nút mở app/web ngoài (đã chốt trong thiết kế) |
| Link độc hại `javascript:` / `data:` | Chặn 3 lớp: engine web, zod ở API, CHECK `url ~* '^https://'` trong DB. Không có `dangerouslySetInnerHTML` |
| Ảnh ngoài hotlink chặn (`referrer`) | `<img referrerPolicy="no-referrer">` + fallback khung chữ khi `onError` |
| Next/Image không cho domain lạ | Dùng `<img>` thuần (repo chưa cấu hình `images.remotePatterns`) |
| Trùng lặp do dán nhiều lần | `unique (user_id, url)` + code `duplicate_url` + thông báo rõ |
| Nhắc quá dày gây khó chịu | 1 lần/ngày phía server + công tắc tắt + "Ẩn hôm nay" |
| Làm hỏng nhạc nền phòng | Panel render theo `activeTab`, không sửa `room-music-player.tsx`; test tay mục 12 của DoD |
| Android phải thêm thư viện nặng | v1 **không** thêm Coil/Media3: chỉ list + mở bằng WebView/Intent |
| Cap dữ liệu | 500 món active/user; note ≤ 500 ký tự; tag 8 × 20 |

---

## 12. Việc bạn cần làm

1. Đọc plan này, chỉnh nếu muốn (ví dụ: có cần **upload ảnh thật** ngay từ v1 không — nếu có, em thêm
   Phase 6 ngay sau Phase 2 để không phải chờ).
2. Nhắn **"làm phase 1"** — em viết file `supabase/migrations/20260101000052_motivation_station.sql`
   + check `verify-db`.
3. Dán file SQL đó vào Supabase SQL Editor (một lần, `begin; … commit;`).
4. Em làm tiếp phase 2 → 5, mỗi phase chạy test + CI, xong thì PR + merge.

**Phase 6 (tuỳ chọn, làm sau nếu bạn muốn upload ảnh từ máy):** tạo bucket private
`motivation-media`, policy `auth.uid() = owner`, route `/api/agent/motivation/upload` cấp **signed
upload URL** để browser PUT thẳng lên Storage (tránh giới hạn body của Next), DB chỉ lưu `storage_path`
+ hiển thị qua signed download URL. Hạn mức: ảnh ≤ 5 MB, tổng ≤ 500 MB, chỉ `image/*`.

---

## 10. Cập nhật sau Phase 4 — nhúng đa nguồn (2026-12-18)

Chủ app báo: bấm "Mở" trên thẻ TikTok thì video mở ở tab mới, lượt xem tăng mà không xem được
ngay trong web. Vì vậy quyết định cũ *"chỉ YouTube nhúng, nguồn khác mở app"* được đổi:

| Trước | Sau |
|---|---|
| `buildMotivationEmbedSrc` chỉ YouTube, `null` cho mọi nguồn khác | YouTube `/embed/<id>`, TikTok `https://www.tiktok.com/player/v1/<id>`, Facebook `https://www.facebook.com/plugins/video.php?href=…`, Instagram `/reel|p|tv/<code>/embed/`; chỉ link thường/ảnh/`vm.tiktok.com` mới trả `null` |
| Khung 16:9 cho tất cả | `motivationEmbedIsVertical` → TikTok và Instagram reel/tv dùng khung 9:16 (`h-[420px]`), còn lại 16:9 |
| Bấm "Mở" = mở tab mới | Bấm "Phát" = phát ngay trong thẻ, có dòng "Không phát được? Mở trên …" dự phòng |
| Mỗi lần bấm là +1 lượt xem | Chỉ +1 lượt xem cho mỗi thẻ trong một phiên (không tính khi bấm Dừng/Phát lại) |

Ghi chú: nhúng phụ thuộc chính sách của nền tảng (video riêng tư, chặn theo vùng, chặn cookie
bên thứ ba sẽ không phát được) — vì thế luôn giữ link nguồn.

### Android WebView (cùng ngày)

Chủ app yêu cầu Android cũng phát trong app, không nhảy sang TikTok. Đã làm:

- `util/MotivationStationEngine.kt`: thêm `tiktokVideoId`, `instagramShortcode`, `embedUrl` cho
  TikTok (`tiktok.com/player/v1/<id>`), Facebook (`plugins/video.php`), Instagram (`/<reel|p|tv>/<code>/embed/`),
  `embedIsVertical`, `playerUrl` (embed nếu có, không thì URL gốc) — **cùng luật với web**.
- `ui/MotivationPlayerDialog.kt`: `Dialog` full-width chứa `AndroidView(WebView)`; bật JS + DOM storage,
  tắt yêu cầu cử chỉ khi phát, khung 9:16 cho TikTok/reel, có nút mở bằng app gốc.
- `util/MotivationStationClient.kt`: thêm `fetchFileUrl(path)` (gọi `/api/agent/motivation/file`) để ảnh
  upload từ web xem được trong WebView.
- `ui/MotivationStationSheet.kt`: nút thẻ đổi thành **Phát** cho nguồn phát được, mở dialog thay vì
  `Intent.ACTION_VIEW`; lượt xem vẫn chỉ tính khi thực sự mở.
- Test: `MotivationStationEngineTest` thêm case TikTok/Facebook/Instagram/`playerUrl`/`embedIsVertical`.

### Sửa lỗi "vẫn không phát được" trên máy thật

Ba nguyên nhân khiến video im lặng trong WebView, đã xử lý:

| Nguyên nhân | Cách sửa |
|---|---|
| WebView mặc định gửi UA có đuôi `; wv)` → TikTok/Meta trả trang "browser not supported" | Đặt UA Chrome mobile (không có `wv`) cho WebView |
| YouTube embed trả **Error 153** vì request không có `Referer` | `loadUrl(url, "Referer" → https://focusgate.app/, "Origin" → …)` |
| TikTok đã ngừng phục vụ `embed/v2` cho phần lớn video | Đổi sang player chính thức `https://www.tiktok.com/player/v1/<id>` (web + Android) |

### TikTok lỗi dù YouTube chạy (WebView)

Trình phát TikTok dùng iframe chính thức trong Android WebView. Cả hộp thoại phát và bảng điều khiển web trên Android đều đặt kích thước WebView bằng `MATCH_PARENT`. Khi dùng `WRAP_CONTENT`, máy ảo Android 16 từng báo khung Android cao 583 px nhưng iframe bên trong cao 0 px dù thời gian phát vẫn tăng. Sau khi đổi kích thước, iframe đo được 348 × 424 px CSS và hiển thị hình chuyển động.

| Giai đoạn | Cách xử lý |
|---|---|
| Khởi tạo | Đăng ký nhận sự kiện trước khi gán URL cho iframe. Dùng thông tin phiên bản WebView của máy. Chờ tối đa 30 giây khi tải lần đầu. |
| Chờ phát | Khi nhận `onPlayerReady`, gửi `play` và `unMute`. Cần hai lần báo thời gian để xác nhận video đang chạy. Hiện **Chạm để phát** khi gặp lỗi 3002 hoặc chưa thấy tiến độ sau 2,5 giây. |
| Thử nguồn khác | Nếu TikTok báo lỗi phát hoặc hết 10 giây sau khi trình phát sẵn sàng mà thời gian vẫn đứng yên, chuyển từ `player/v1` sang `embed/v2`, sau đó tới trang gốc. Tạm dừng sau khi video đã phát sẽ hủy bộ đếm chờ. |

Khi mở trực tiếp trang TikTok, ứng dụng kiểm tra mỗi giây trong tối đa 11 giây. Nếu video đang dừng, ứng dụng yêu cầu phát một lần và chờ thời gian phát tăng. Nếu hết nguồn, ứng dụng báo lỗi và cho phép thử lại hoặc mở ứng dụng gốc.

`MotivationPlayerTest` kiểm tra iframe giả lập khi tải đệm, khi phát, khi đứng ở khung đầu tiên và khi gặp lỗi. `localVideoRendersInDialog` tạo video ngay trên thiết bị và so sánh các điểm ảnh ở giữa khung phát. Để kiểm tra hình ảnh của video TikTok công khai, truyền `-e tiktokId <id> -e tiktokAuthor <tên_không_có_@>` cho AndroidJUnitRunner khi chạy `liveTikTokVideo`. Mặc định bộ kiểm thử bỏ qua ca cần mạng này.
