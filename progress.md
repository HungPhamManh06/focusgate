# Progress — Cải thiện UI/UX tổng thể Web + Android

## Phiên 2026-12-24 — Lập kế hoạch, nghiên cứu song song & triển khai đợt 1
- Khôi phục ngữ cảnh; sao lưu kế hoạch Guard cũ vào `.planning/archive/guard-integrity/`.
- Đọc skill `planning-with-files`, `frontend-design`, `accessibility`, `ui-ux-pro-max`, `dispatching-parallel-agents`, `subagent-driven-development`.
- Chạy `ui-ux-pro-max` design-system; viết lại `task_plan.md`, `findings.md`, `progress.md` (Phase 0–7).
- Thử spawn `general-purpose` → bị từ chối; chỉ `researcher-web` khả dụng. Đã chạy 4 agent nghiên cứu song song đợt 1.
- Sửa đợt 1: shell (command palette, mobile trigger), form/tasks/settings/wallet/toast/confirm/error, Android role cho clickable + checkbox consent.

## Phiên 2026-12-24 — Đợt 2: hoàn tất Phase 4–6

### Đã làm
- Chạy 4 sub-agent `researcher-web` song song đợt 2 (Lịch & Planner, Focus Timer, Biểu đồ & Thống kê, Android chữ lớn); tóm tắt vào `findings.md` mục 8.
- Phase 4: `apps/web/app/(app)/page.tsx` — chuyển khối DailyMissionCard + Wallet + NextMove lên ngay sau MobileMissionStrip, trước các thẻ phụ (Guard, Accountability, Game Loop, Mood, Rank...).
- Phase 5:
  - `planner/deadline-mini-calendar.tsx`: nút tháng 36px, nhãn Việt, tháng `aria-live="polite"`, icon ẩn.
  - `planner/templates-routines-card.tsx`: nút xóa 36px, nhãn theo tên quy tắc, icon ẩn.
  - `planner/add-plan-task.tsx`: nút thêm 36px, icon ẩn.
  - `planner/planner-mode-switcher.tsx`: nút chuyển chế độ 40px, icon ẩn.
  - `planner/planner-tabs-shell.tsx`: tab 40px, icon ẩn.
  - `planner/plan-task-row.tsx`: nút 36px.
  - `statistics/page.tsx`: nhóm chọn kỳ có `role="group"` + nhãn, nút 36px, `aria-current="true"`.
  - `focus/focus-timer.tsx`: đồng hồ tối giản có `role="timer"` + `aria-live="off"`.
- Phase 6:
  - `HomeScreen.kt`: nhãn tab dock có `TextOverflow.Ellipsis`.
  - `GuardOffSheet.kt`: bỏ emoji trang trí khỏi tiêu đề.
  - Đã kiểm tra: mọi bottom sheet đều đã có `verticalScroll`/`LazyColumn`; `TopAppBar` đã ellipsis.
- Cập nhật `task_plan.md`, `findings.md` theo trạng thái mới (Phase 0–7 complete cho phạm vi đã chọn).

### Kiểm tra đã chạy
- `npm run typecheck -w @focusgate/web` → pass.
- `npm run web:build` → pass.
- `:app:compilePersonalDebugKotlin` (JDK 17, Android SDK trong `.android-tools`) → BUILD SUCCESSFUL.
- Chưa chạy bộ test web đầy đủ; chưa xem UI thật trên trình duyệt/emulator.

## Phiên 2026-12-24 — Đợt 3: hoàn tất Phase 8

### Đã làm
- Chạy 3 sub-agent `researcher-web` song song: phím mũi tên cho tablist (APG Tabs), thay thế kéo-thả (SC 2.5.7 / G219), bảng dữ liệu cho biểu đồ (W3C Complex Images). Tóm tắt ở `findings.md` mục 9.
- Tạo `components/ui/tab-keys.ts` với `handleTabListKeyDown` (ArrowLeft/ArrowRight/Home/End).
- Áp dụng cho 8 thanh tab: planner, settings, devices, statistics, wallet, focus-aside, chill-lounge (relax), replay-deck (discover): thêm `id`/`aria-controls`/`role="tabpanel"`/`aria-labelledby`, roving tabindex. Bộ lọc ở `rank-challenge-history` đổi sang `role="group"` + `aria-pressed`, nút to hơn.
- `components/charts/bar-chart.tsx`: bọc `<figure>`, thêm `<details>` "Xem dữ liệu dạng bảng / View data as a table" với bảng có `<caption>` và `<th scope>`.
- `upcoming-planner-view.tsx`: nói rõ dùng nút Dời ngày là không cần kéo; nút 36px, ô hoàn thành 24px, mục chọn ngày 40px.
- `v3-goals-timeline.tsx`: nút khung giờ và "+" 32px, nút xóa khung giờ 28px có nhãn Việt, nút tự động xếp giờ 36px, bỏ emoji.
- `chill-lounge-client.tsx`: bỏ emoji trong thông báo hết giờ.
- Cập nhật `task_plan.md` (Phase 8 complete), `findings.md`.

### Kiểm tra đã chạy
- `npm run typecheck -w @focusgate/web` → pass.
- `npm run web:build` → pass.
- Android không sửa đợt này; lần compile trước vẫn qua.
- Chưa chạy bộ test web đầy đủ và chưa xem UI thật trên trình duyệt/emulator.

## Phiên 2026-12-24 — Đợt 4: rà chữ nhỏ thẻ trang chủ

### Đã làm
- Chạy 2 sub-agent `researcher-web`: cỡ chữ tối thiểu và trạng thái trống (tóm tắt trong `findings.md` mục 10).
- Nâng mọi cỡ chữ dưới 11px lên 11px ở 9 thẻ trang chủ: daily-mission-card, game-loop-hub, evening-clutch-launcher, gatebuddy-sanctuary-room, guard-integrity-card, morning-ritual-banner, rank/dashboard-rank-pulse-card, reward-wallet-card, mobile-mission-strip. Tổng 9 file, 33 dòng.
- Không đổi cỡ chữ ở thẻ phụ ngoài trang chủ (rank, analytics, discover, relax...) — ghi làm việc tùy chọn.

### Kiểm tra
- `npm run typecheck -w @focusgate/web` → pass.
- `npm run web:build` → pass.
- Chưa xem UI thật và chưa chạy bộ test web đầy đủ.

### Bước tiếp theo
- Người dùng xem UI thật (375px, desktop, emulator Android), rồi cho phép commit/push.

## Phiên 2026-12-24 — Feature slice: Adaptive Focus Radio web UI + verify
- Re-ran typecheck and full web test suite: pass (531 tests, 0 fail).
- Added `apps/web/components/domain/adaptive-focus-radio.tsx` (compact panel: station, active layer, countdown, station picker) using pure `focus-radio` domain.
- Wired panel into `apps/web/app/(app)/focus/focus-timer.tsx` below FocusSoundscape.
- Streak Shield remains pure-domain + tests (migration/UI deferred).
- Typecheck pass; web build pass.
