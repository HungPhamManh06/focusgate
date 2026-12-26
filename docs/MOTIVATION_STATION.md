# Trạm Động Lực (Motivation Station)

Nơi lưu video / ảnh / câu nói truyền cảm hứng để mở lại đúng lúc cần, cộng với thẻ nhắc 1 lần/ngày,
sau phiên focus, và từ nút "Thèm mua gì đó?" trong Đổi thưởng ngoài đời.

- Kế hoạch đầy đủ: `docs/MOTIVATION_STATION_PLAN.md`
- Migration: `supabase/migrations/20260101000052_motivation_station.sql`
- Trạng thái: **Phase 1 (DB) + Phase 2 (engine/data/API web) + Phase 3 (UI web) + Phase 4 (Android) + Phase 6 (Storage server) xong**; Phase 5 (tài liệu cuối) đang chờ.

## 1. Bật tính năng (một lần)

1. Supabase → **SQL Editor** → dán **toàn bộ** `20260101000052_motivation_station.sql` → **Run**
   (file đã bọc `begin; … commit;`, chạy lại nhiều lần không hỏng).
2. Kiểm tra:

```sql
select public.rpc_motivation_get();            -- {items: [], stats: {total: 0, …}}
select public.rpc_motivation_storage_usage();  -- {usedBytes: 0, capBytes: 500000000, maxFileBytes: 5242880}
select id, public, file_size_limit, allowed_mime_types
  from storage.buckets where id = 'motivation-media';
```

File migration **tự tạo bucket private `motivation-media`** (5 MB/file, chỉ 5 định dạng ảnh) và 3 policy
`select/insert/delete` khoá theo thư mục `<user_id>/…`. Trong môi trường local PGlite (CI, không có schema
`storage`) phần này được bỏ qua an toàn bằng `to_regclass(...)`.

## 2. Luật dữ liệu

| Luật | Chi tiết |
|---|---|
| Nguồn | Đúng **một** trong hai: `url` (`https://`, ≤ 2048) **hoặc** `storage_path` (`<user_id>/<file>.<ext>`) |
| Loại | `kind ∈ video / image / link`; `provider ∈ youtube / tiktok / facebook / instagram / upload / other` |
| Upload | Chỉ **ảnh** (JPG/PNG/WEBP/GIF/AVIF), ≤ **5 MB**/ảnh, ≤ **500 MB**/tài khoản; video luôn là link |
| Tiêu đề / ghi chú | 1–120 ký tự / ≤ 500 ký tự ("vì sao nó truyền cảm hứng cho tôi") |
| Tag | ≤ 8 thẻ, mỗi thẻ ≤ 20 ký tự, tự lowercase + bỏ trùng |
| Trùng lặp | `unique (user_id, url)` và `unique (user_id, storage_path)` ⇒ `duplicate_url` |
| Giới hạn | 500 thẻ active/tài khoản ⇒ `too_many_items` |
| Xoá | Không xoá cứng: `archive` (ẩn khỏi danh sách, giữ lịch sử xem) |
| Riêng tư | RLS: chỉ chủ tài khoản `select`; ghi qua RPC `security definer` |
| Nhắc | 1 thẻ/ngày (`motivation_settings.last_nudge_on`), tắt được, đồng bộ mọi thiết bị |

## 3. RPC

| RPC | Việc |
|---|---|
| `rpc_motivation_get(p_kind, p_tag, p_query)` | Danh sách + `stats{total,videos,images,links,pinned,views,lastViewedAtMs,tags[]}` |
| `rpc_motivation_upsert_item(p_id, p_title, p_url, p_kind, p_provider, p_note, p_tags, p_pinned, p_storage_path)` | Thêm/sửa |
| `rpc_motivation_archive_item(p_id, p_archived)` | Ẩn/hiện |
| `rpc_motivation_set_pinned(p_id, p_pinned)` | Ghim |
| `rpc_motivation_mark_viewed(p_id)` | `view_count + 1`, `last_viewed_at = now()` |
| `rpc_motivation_random(p_kind)` | 1 thẻ ngẫu nhiên (hoặc `null`) |
| `rpc_motivation_nudge()` | Thẻ của hôm nay: `{item, shownToday, nudgeEnabled}` |
| `rpc_motivation_set_nudge(p_enabled)` | Bật/tắt nhắc |
| `rpc_motivation_storage_usage()` | `{usedBytes, fileCount, capBytes, maxFileBytes}` |

## 4. API upload ảnh (Phase 6)

Bucket private ⇒ mọi thao tác đi qua signed URL, không có file nào chạy qua Next.js route.

```bash
BASE="https://<your-app-host>"
TOKEN="<access token>"

# 1) Xin vé upload (kiểm tra định dạng + hạn mức ở server)
curl -s -X POST "$BASE/api/agent/motivation/uploads" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"contentType":"image/jpeg","sizeBytes":842133}'
# → {"bucket":"motivation-media","path":"<uid>/<uuid>.jpg","token":"…","signedUrl":"…",
#    "maxFileBytes":5242880,"usedBytes":0,"capBytes":524288000}

# 2) PUT bytes thẳng lên signedUrl (ví dụ dùng curl với file thật)
curl -s -X PUT "<signedUrl>" -H "Content-Type: image/jpeg" --data-binary @cover.jpg

# 3) Lưu thẻ với path vừa upload
curl -s -X POST "$BASE/api/agent/motivation/items" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"op":"upsert","title":"Ảnh bìa sổ tay","storagePath":"<path từ bước 1>",
       "kind":"image","provider":"upload","note":"Ảnh tự chụp","tags":["note"]}'

# 4) Hiển thị: xin signed download URL (hết hạn 1 giờ)
curl -s -X POST "$BASE/api/agent/motivation/file" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"path":"<path>"}'
```

Lỗi upload: `401` chưa đăng nhập · `503 storage_unavailable` (chưa cấu hình Supabase / chạy local) ·
`400` với `code ∈ invalid_type | too_large | quota_exceeded | invalid_path | unknown`.

**Bảo mật:** server luôn tự sinh `path = <uid>/<uuid>.<ext>` (không nhận path từ client), kiểm hạn mức
bằng RPC trước khi cấp vé, và policy của bucket chặn mọi truy cập ngoài thư mục của chính mình.

## 4b. API đọc/ghi (Phase 2)

| Method | Đường dẫn | Body / query | Trả về |
|---|---|---|---|
| GET | `/api/agent/motivation` | `?kind=video&tag=focus&q=...` | snapshot `{items[], stats{}}` |
| POST | `/api/agent/motivation/items` | `{op:"upsert", title, url?, storagePath?, kind?, provider?, note?, tags?, pinned?}` | `{item, snapshot}` |
| POST | `/api/agent/motivation/items` | `{op:"archive", id, archived?}` | `{snapshot}` |
| POST | `/api/agent/motivation/items` | `{op:"pin", id, pinned}` | `{snapshot}` |
| POST | `/api/agent/motivation/view` | `{itemId}` | `{viewCount, lastViewedAtMs, snapshot}` |
| GET | `/api/agent/motivation/nudge` | — | `{item, shownToday, nudgeEnabled}` |
| POST | `/api/agent/motivation/nudge` | `{enabled}` | `{nudgeEnabled, snapshot}` |

```bash
# Lưu một video YouTube
curl -s -X POST "$BASE/api/agent/motivation/items" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"op":"upsert","title":"Bài nói truyền cảm hứng",
       "url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ","kind":"video","provider":"youtube",
       "note":"Nghe lúc tụt mood","tags":["focus","startup"]}'

# Lưu ảnh (sau khi PUT file lên signedUrl ở mục 4)
curl -s -X POST "$BASE/api/agent/motivation/items" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"op":"upsert","title":"Ảnh bìa sổ tay","storagePath":"<uid>/<uuid>.jpg",
       "kind":"image","provider":"upload","tags":["note"]}'

# Thẻ của hôm nay (1 thẻ/ngày, đồng bộ mọi thiết bị)
curl -s "$BASE/api/agent/motivation/nudge" -H "Authorization: Bearer $TOKEN"
```

Phía web dùng server actions (`lib/actions/motivation.ts`) thay cho fetch: `motivationLoadAction`,
`motivationUpsertAction` (validate trước bằng `validateMotivationInput` rồi mới gọi server),
`motivationArchiveAction`, `motivationPinAction`, `motivationViewedAction`, `motivationRandomAction`,
`motivationNudgeAction`, `motivationSetNudgeAction`.

## 4c. UI web (Phase 3)

Tất cả nằm trong `apps/web/components/domain/motivation-station/`:

| File | Vai trò |
|---|---|
| `motivation-card.tsx` | Một thẻ: **video phát tại chỗ** — YouTube (`/embed/<id>`), TikTok (`player/v1/<id>`), Facebook (`plugins/video.php`), Instagram (`/embed/`); bấm mới phát, mỗi lúc 1 video, TikTok/reel dùng khung 9:16, thẻ nào cũng có link "Mở trên …" dự phòng. Ảnh mở lightbox, link thường mở tab mới. Ghim / lưu trữ / tag / lượt xem / "xem lần cuối". |
| `motivation-add-form.tsx` | Dán link → parse ngay trên máy (hiện nhà cung cấp + kind + thumbnail YouTube) rồi mới lưu; kèm tiêu đề, ghi chú, tag, ghim. Có nút **chọn ảnh** để upload. |
| `motivation-station-panel.tsx` | Tab "Trạm động lực" trong phòng GateBuddy: lọc theo kind/tag, tìm kiếm (debounce 300ms), 🎲 Liều động lực, bật/tắt nhắc 1 thẻ/ngày, link sang thư viện. |
| `motivation-library-client.tsx` | Trang `/motivation`: cả bảng ảnh/video, cùng bộ lọc + 🎲, thêm thẻ, ghim/lưu trữ. |
| `motivation-nudge-card.tsx` | Nhắc đầu phòng: 1 thẻ/ngày lấy từ `rpc_motivation_nudge()`; "Đổi thẻ" lấy thẻ khác, "Ẩn hôm nay" chỉ ghi `localStorage` (không đốt thẻ phía server). |
| `motivation-break-card.tsx` | Nhắc sau phiên focus, nằm trong `session-debrief-modal.tsx`. |

Điểm nhắc thứ ba: cuối `reward-shop-panel.tsx` có link **"Thèm mua gì đó? → Xem lại vì sao bạn bắt đầu trước đã"** dẫn sang `/motivation`.

Luồng upload ảnh (dùng vé ký sẵn của Phase 6):

1. `POST /api/agent/motivation/uploads` `{contentType, sizeBytes}` → `{signedUrl, token, path}` (kiểm MIME + ≤ 5 MB + hạn mức 500 MB).
2. `PUT signedUrl` với đúng `Content-Type` để đẩy file lên bucket `motivation-media`.
3. `motivationUpsertAction({storagePath: path, kind: "image", provider: "upload"})`.
4. Khi hiển thị: `POST /api/agent/motivation/file` `{path}` → `{url}` (URL ký 1 giờ, chỉ chủ sở hữu).

Nhúng đa nguồn (bổ sung sau Phase 4): `buildMotivationEmbedSrc` trả URL player cho YouTube, TikTok,
Facebook, Instagram; `motivationEmbedIsVertical` quyết định khung 9:16 hay 16:9. Link `vm./vt.tiktok.com`
(shortlink không có id) và link thường vẫn mở tab mới. Mọi thẻ phát được đều có thêm dòng
"Không phát được? Mở trên TikTok/Facebook/Instagram" vì trình duyệt có thể chặn nhúng.

Menu: `/motivation` nằm ở nhóm **Khám phá** với icon `Flame`, cạnh Trạm xả hơi.
Nhạc nền phòng (`room-music-player.tsx`) **không bị đụng**: player luôn mount, panel motivation chỉ render khi tab mở.

## 4d. Android (Phase 4)

| File | Vai trò |
|---|---|
| `apps/android/.../util/MotivationStationEngine.kt` | Bản Kotlin thuần của engine web: `parseLink` (chỉ https, bỏ `utm_*`/`si`/`fbclid`…, nhận YouTube `watch`/`youtu.be`/`shorts`/`embed`/`live`, TikTok, Facebook, Instagram, ảnh, còn lại `link`), `embedUrl`, `thumbnailFor`, `normalizeTags`, `validateInput` + `errorMessage` (VI/EN, cùng mã lỗi với web), `pickCardOfDay` (hash + murmur finalizer), `dayKey`, `formatViewCount`, `formatLastViewed`, `summarize`. |
| `apps/android/.../util/MotivationStationClient.kt` | Gọi 4 endpoint `/api/agent/motivation*` qua `PlanSyncManager.withValidToken` (khuôn `RewardShopClient`). Offline/không đăng nhập ⇒ `null` + `lastSyncError`, UI chỉ hiện "offline". Parser tách riêng (`parseStation`, `parseSnapshotWrapper`, `parseNudge`) để test được trên JVM. |
| `apps/android/.../ui/MotivationStationSheet.kt` | Sheet trong phòng: thẻ hôm nay + công tắc nhắc 1 thẻ/ngày, lọc Video/Ảnh/Liên kết, 🎲 Liều động lực (ổn định theo ngày), form dán link (hiện ngay nhà cung cấp + kind + videoId hoặc lỗi), tiêu đề/ghi chú/tag/ghim, danh sách thẻ với **Phát** / Ghim / Ẩn + lượt xem + "xem lần cuối". |
| `apps/android/.../ui/MotivationPlayerDialog.kt` | **WebView player trong app**: nạp embed chính thức (YouTube/TikTok/Facebook/Instagram), TikTok & reel dùng khung 9:16 (520dp) còn lại 16:9, JS + DOM storage bật, `mediaPlaybackRequiresUserGesture=false`, có nút "Mở bằng app …" dự phòng khi nguồn chặn nhúng. Ảnh upload lấy URL ký sẵn qua `POST /api/agent/motivation/file` rồi cũng hiển thị trong WebView. |
| `apps/android/.../ui/HomeScreen.kt` | Nút **"🔥 Trạm động lực (vì sao bạn bắt đầu)"** ngay dưới nút Đổi thưởng ngoài đời trong menu nhanh + `ModalBottomSheet` host. |
| `apps/android/app/src/test/.../MotivationStationEngineTest.kt` | **11 test**: nhận link YouTube (kèm bỏ tracking), chặn `http://`/`javascript:`/`data:`, nhận TikTok/FB/IG/ảnh/link, thumbnail + embed YouTube (Android mở bằng app, xem mục 4d), chuẩn hoá tag, validate biên + `storagePath`, thông báo VI/EN, thẻ-theo-ngày ổn định, `dayKey`, format. |
| `apps/android/app/src/test/.../util/MotivationStationClientTest.kt` | **5 test**: parse snapshot đầy đủ, kind/provider lạ ⇒ mặc định an toàn, body rác ⇒ `null`, mở `{snapshot:…}` của endpoint ghi, parse nudge (có/không có thẻ). |

Ghi chú: Android **không** tải thumbnail native và **không** có nút chọn ảnh (repo chưa có
Coil/picker) — ảnh dán URL, ảnh upload từ web vẫn mở qua link ký sẵn.
Video **phát ngay trong app** bằng WebView (`MotivationPlayerDialog`): YouTube, TikTok
(`player/v1/<id>`), Facebook, Instagram dùng embed chính thức; shortlink `vm./vt.tiktok.com`, link
thường và ảnh không nhúng được thì WebView mở trang gốc.

Để phát được trên máy thật, WebView được cấu hình: UA Chrome mobile (bỏ đuôi `wv` mà TikTok/Meta chặn),
gửi `Referer`/`Origin` theo từng nguồn (thiếu là YouTube báo Error 153), `mediaPlaybackRequiresUserGesture=false`,
`mixedContentMode` và **third-party cookie** (TikTok trả 403 cho CDN video nếu thiếu). TikTok còn được nạp
trong một host page (`loadDataWithBaseURL` + iframe) để gửi `play` và nhận `onPlayerError`; khi lỗi thì
tự chuyển `player/v1` → `embed/v2` → trang gốc. UI có spinner, thông báo lỗi + "Thử lại", nút "Trang gốc" và "Mở bằng app …"
(`Intent.ACTION_VIEW`); máy thiếu `Android System WebView` sẽ hiện cảnh báo thay vì khung đen.

## 5. Kiểm chứng hiện tại

| Lệnh | Kết quả |
|---|---|
| `npm run verify:all` | lint + typecheck + test + `db:verify` **412 pass / 0 fail** (22 check motivation) |
| `npm test -w @focusgate/web` | **575 pass / 0 fail** (9 test engine link, 5 test hạn mức upload, 5 integration test DB, 8 test nối dây UI Phase 3) |
| `npm run web:build` | OK (`/motivation` + 6 route `/api/agent/motivation/*` render động) |

## 6. Việc còn lại

- Phase 3 ✅ (tab trong phòng, trang `/motivation`, 3 điểm nhắc, nút upload ảnh).
- Phase 4 ✅ (Android: engine + client + sheet + nút "🔥 Trạm động lực" trong menu nhanh).
- Phase 5: tài liệu cuối + PR.
