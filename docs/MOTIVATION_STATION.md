# Trạm Động Lực (Motivation Station)

Nơi lưu video / ảnh / câu nói truyền cảm hứng để mở lại đúng lúc cần, cộng với thẻ nhắc 1 lần/ngày,
sau phiên focus, và từ nút "Thèm mua gì đó?" trong Đổi thưởng ngoài đời.

- Kế hoạch đầy đủ: `docs/MOTIVATION_STATION_PLAN.md`
- Migration: `supabase/migrations/20260101000052_motivation_station.sql`
- Trạng thái: **Phase 1 (DB) + Phase 6 (Storage, phần server) xong**; Phase 2–5 (engine/UI/Android/docs cuối) đang chờ.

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

## 5. Kiểm chứng hiện tại

| Lệnh | Kết quả |
|---|---|
| `npm run verify:all` | lint + typecheck + test + `db:verify` **332 pass / 0 fail** (22 check motivation) |
| `npm test -w @focusgate/web` | **366 pass / 0 fail** (5 test hạn mức upload) |
| `npm run web:build` | OK (`/api/agent/motivation/uploads`, `/api/agent/motivation/file` render động) |

## 6. Việc còn lại

- Phase 2: engine link + data layer RPC + server actions + 3 route `motivation/items|view|nudge`.
- Phase 3: tab trong phòng + trang `/motivation` + 3 điểm nhắc + **nút upload ảnh** (dùng route ở mục 4).
- Phase 4: Android engine/client/sheet.
- Phase 5: tài liệu cuối + PR.
