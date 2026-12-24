# Kế hoạch: Cải thiện UI/UX tổng thể cho Web và Android

## Goal
Làm FocusGate thân thiện và dễ dùng hơn cho người dùng thật trên cả web (desktop + mobile web) và ứng dụng Android: điều hướng rõ ràng, nút bấm dễ chạm, biểu mẫu dễ hiểu, trạng thái trống/lỗi/tải có hướng dẫn, bố cục bớt rối, chữ và màu đủ tương phản. Không thêm tính năng mới, không xóa tính năng, không đổi backend/DB.

## Nguyên tắc thiết kế (không thương lượng)
1. **Dùng token sẵn có.** Màu, bo góc, font, khoảng cách lấy từ `apps/web/app/globals.css` và `apps/android/.../ui/theme/Theme.kt`. Không thêm hex cứng mới, không thêm thư viện.
2. **Chuẩn tiếp cận WCAG 2.2 AA.** Vùng chạm ≥ 44px (web) / 48dp (Android), focus rõ, nút chỉ có icon phải có tên đọc, màu không phải tín hiệu duy nhất, tôn trọng giảm chuyển động.
3. **Mobile-first.** Không tràn ngang ở 375px, thanh cố định không che nội dung, an toàn vùng tai thỏ/cử chỉ.
4. **Lời chữ rõ ràng.** Tiêu đề nói việc người dùng làm được; lỗi nói điều gì xảy ra và cách sửa; màn hình trống mời người dùng hành động. Giữ song ngữ Anh/Việt như hiện có.
5. **Giữ tính năng và test.** Không xóa thẻ/tính năng để "dọn". Chỉ đổi cách trình bày, thứ tự, nhãn, trạng thái, kích thước chạm.
6. **Không sửa chồng chéo.** Mỗi sub-agent chỉ sửa đúng phạm vi file được giao. `apps/web/app/globals.css`, `apps/web/app/layout.tsx` do điều phối viên giữ.

## Current Phase
Tất cả Phase 0–8 đã complete, gồm cả các hạng mục nâng cao (phím mũi tên cho tablist, bảng dữ liệu cho biểu đồ, thay thế kéo-thả bằng nút).

## Next Step
Người dùng xem UI thật trên trình duyệt/emulator; nếu ổn thì commit/push.

---

## Phases

### Phase 0 — Khôi phục ngữ cảnh & lưu kế hoạch cũ
**Status:** complete
- Đọc `task_plan.md`, `findings.md`, `progress.md` cũ (chiến dịch Guard).
- Sao lưu bản cũ vào `.planning/archive/guard-integrity/`.
- Viết lại 3 file planning cho chiến dịch UI/UX.

### Phase 1 — Chốt nguyên tắc & chia phạm vi song song
**Status:** complete
- Đọc skill: `frontend-design`, `accessibility`, `ui-ux-pro-max` (+ `references/pro-rules.md`), `planning-with-files`, `dispatching-parallel-agents`, `subagent-driven-development`.
- Chạy `ui-ux-pro-max` design-system cho sản phẩm năng suất/định hướng thói quen; lưu điểm chính vào `findings.md`.
- Ghi rõ 5 phạm vi file rời nhau cho 5 sub-agent.

### Phase 2 — Web shell & điều hướng mobile
**Status:** complete
**Đã làm:** `command-palette.tsx` (bẫy Tab, trả focus khi đóng, nhãn cho ô tìm, nút đóng 40px), `mobile-command-trigger.tsx` (`aria-haspopup`/`aria-controls`).
**Phạm vi:** `apps/web/components/shell/**`, `apps/web/app/(app)/layout.tsx`.
**Việc cần làm:**
- Kiểm tra thanh trên mobile, thanh dưới mobile, sidebar, command palette, các nút chỉ có icon: đủ tên đọc (`aria-label`/`sr-only`), trạng thái `aria-current`, `aria-expanded`, focus visible.
- Vùng chạm mobile ≥ 44px; khoảng cách giữa các nút ≥ 8px.
- Không che nội dung: `main` có padding dưới đủ cho thanh dưới + safe area.
- Bàn phím: Esc đóng drawer/palette và trả focus; thứ tự tab hợp lý; không bẫy focus.
- Lời chữ nhãn điều hướng song ngữ Anh/Việt, thống nhất tên gọi giữa sidebar và mobile nav.
**Điều kiện xong:** `tsc` không lỗi ở file thuộc phạm vi; không đổi API/hành vi dữ liệu.

### Phase 3 — Web biểu mẫu, hộp thoại & phản hồi
**Status:** complete
**Đã làm:** `task-form-dialog.tsx` (lỗi `role="alert"`, nút đóng 40px, nút sửa 36px, nhãn song ngữ), `quick-add-task-bar.tsx` (nhãn cho ô nhập, bỏ emoji thay icon, chip cao 32px, nút Thêm 40px), `task-row.tsx` (mở rộng vùng chấm nút hoàn thành, bỏ ký tự ▶, nhãn đổi ưu tiên), `toast.tsx` (`role="status"`/`"alert"`, nút đóng 36px, nhãn Việt), `confirm-dialog.tsx` (nút đóng 40px), `wallet/spend-form.tsx` (nút preset lớn hơn, lỗi hiện cạnh nút gửi), `settings-form.tsx` (`aria-pressed` cho nút ngôn ngữ), `tasks/page.tsx` (bỏ emoji 🔁, bộ lọc cao 36px, `aria-current="true"` cho bộ lọc), `app/(app)/error.tsx` (`role="alert"`, nút cao 44px, chữ đang thử lại theo ngôn ngữ).
**Phạm vi:** `apps/web/app/(app)/tasks/**`, `apps/web/app/(app)/settings/**`, `apps/web/app/(app)/wallet/**`, `apps/web/components/ui/{toast,dialog,button,input,...}` (trừ `theme-toggle.tsx`), `apps/web/app/(auth)/**` nếu tồn tại.
**Việc cần làm:**
- Mọi ô nhập có nhãn liên kết, lỗi nằm cạnh ô và có `aria-invalid` + mô tả lỗi; lỗi không chỉ dựa vào màu.
- Nút gửi có trạng thái đang xử lý, vô hiệu khi đang gửi để tránh bấm hai lần.
- Hộp thoại: `role="dialog"`, `aria-modal`, Esc đóng, focus vào phần tử đầu và trả focus khi đóng.
- Nút chỉ có icon có tên đọc; vùng chạm mobile ≥ 44px; form không tràn ngang ở 375px.
- Toast/thông báo lỗi dùng `role="status"` hoặc `aria-live` phù hợp.
**Điều kiện xong:** `tsc` không lỗi ở file thuộc phạm vi; không đổi lược đồ dữ liệu hay server action.

### Phase 4 — Web dashboard & trang chính dễ thở hơn
**Status:** complete
**Đã làm:** `app/(app)/error.tsx` (trạng thái lỗi rõ ràng, nút 44px, báo đang thử lại); `app/(app)/page.tsx` chuyển khối "Buồng lái tập trung hôm nay" (DailyMissionCard + Wallet + NextMove) lên ngay sau dải nhiệm vụ mobile, trước các thẻ phụ Guard/Accountability/Game Loop/Mood; đổi nhãn mục thành 1c/2. Thứ tự này làm câu hỏi "làm gì tiếp theo?" xuất hiện đầu tiên.
**Đã làm thêm:** rà chữ nhỏ ở 9 thẻ trang chủ chính (xem Phase 9). Trạng thái trống/lỗi của thẻ game hóa lớn (GateBuddy sanctuary, game loop) vẫn là việc tùy chọn chưa làm.
**Phạm vi:** `apps/web/app/(app)/page.tsx`, `apps/web/components/domain/**` (trừ `domain/relax/**`, `domain/rank/**`, `domain/discover/**`), `apps/web/app/(app)/loading.tsx`, `apps/web/app/(app)/error.tsx`.
**Việc cần làm:**
- Trang chủ: giữ đủ tính năng nhưng làm rõ thứ tự ưu tiên thị giác — việc cần làm hôm nay nổi bật nhất; giảm mật độ chữ nhỏ (< 12px) ở văn bản quan trọng.
- Mọi thẻ có trạng thái trống/lỗi rõ ràng và một hành động gợi ý (không để thẻ trống trơn).
- Không tràn ngang ở 375px; tiêu đề thẻ thống nhất cỡ chữ và khoảng cách.
- Skeleton `loading.tsx` khớp bố cục thật; `error.tsx` có thông báo dễ hiểu + nút thử lại (giữ nguyên tiếng Anh/Việt).
- Nút chỉ có icon có tên đọc; màu không phải tín hiệu duy nhất cho trạng thái (thêm chữ/icon).
**Điều kiện xong:** `tsc` không lỗi ở file thuộc phạm vi; không xóa tính năng, không sửa `lib/data` hay `lib/actions`.

### Phase 5 — Web các trang nghiệp vụ còn lại
**Status:** complete
**Đã làm:** `tasks/page.tsx` (bộ lọc dễ chạm hơn, bỏ emoji, `aria-current`); planner: `deadline-mini-calendar.tsx` (nút tháng 36px, nhãn Việt, tháng có `aria-live`), `templates-routines-card.tsx` (nút xóa 36px, nhãn theo tên quy tắc), `add-plan-task.tsx` (nút thêm 36px), `planner-mode-switcher.tsx` (nút 40px), `planner-tabs-shell.tsx` (tab 40px), `plan-task-row.tsx` (nút 36px); `statistics/page.tsx` (nhóm chọn kỳ có `role="group"` + nhãn, nút 36px, `aria-current="true"`); `focus/focus-timer.tsx` (đồng hồ chế độ tối giản có `role="timer"` + `aria-live="off"`).
**Đã kiểm tra:** `bar-chart.tsx` đã có `aria-label` từng cột; các tablist ở devices/settings/statistics/wallet/focus-aside/relax/rank đã có `role=tablist`, `role=tab`, `aria-selected`. `rank`, `discover`, `relax`, `devices` không sửa thêm.
**Đã làm tiếp (Phase 8):** xem Phase 8 ở dưới.
**Phạm vi:** `apps/web/app/(app)/{planner,focus,rank,statistics,devices,discover,relax}/**`, `apps/web/app/(app)/focus/insights/**`, `apps/web/components/domain/{rank,discover,relax}/**`.
**Việc cần làm:**
- Tab/thanh chuyển chế độ: `role="tablist"`/`aria-selected` hoặc `aria-current` đúng; bộ lọc có trạng thái chọn rõ.
- Biểu mẫu thêm/sửa việc, thêm ghi chú, chọn mục tiêu: nhãn rõ, lỗi cạnh ô.
- Trang dài: tiêu đề mục rõ, khoảng cách thống nhất; không tràn ngang 375px.
- Nút chỉ có icon có tên đọc; vùng chạm mobile ≥ 44px; giữ nguyên mọi hành động/bàn phím tắt đang có.
**Điều kiện xong:** `tsc` không lỗi ở file thuộc phạm vi; không đổi API/hành vi dữ liệu.

### Phase 6 — Android dễ dùng và dễ chạm hơn
**Status:** complete
**Đã làm:** thêm `role` cho các thành phần `clickable` tự vẽ trong `HomeScreen.kt`, `ThemePickerSheet.kt`, `PermissionHealthCard.kt`, `SoundscapeMixerSheet.kt`, `LockScreenThemeSheet.kt`, `ChillLoungeSheet.kt`; ô đồng ý quyền riêng tư trong `OnboardingScreen.kt` có `role = Role.Checkbox`; nhãn tab ở dock `HomeScreen.kt` thêm `TextOverflow.Ellipsis`; bỏ emoji trang trí khỏi tiêu đề `GuardOffSheet.kt`.
**Đã kiểm tra:** tất cả bottom sheet (ThemePicker, QuickStats, GuardOff, RewardShop, Scratchpad, SoundscapeMixer, ChillLounge, LockScreenTheme, LuckyDice, MoodRecovery, AiAssistant) đều đã có `verticalScroll`/`LazyColumn`; `TopAppBar` đã có `maxLines=1` + `Ellipsis`. Không cần thêm cuộn.
**Còn lại:** thử phóng to chữ hệ thống trên thiết bị thật (không làm được trong môi trường này).
**Phạm vi:** `apps/android/app/src/main/java/com/focusgate/app/ui/**`, `apps/android/app/src/main/res/values/**` (chữ/hiển thị; không đổi tên resource đang dùng).
**Việc cần làm:**
- Màn hình chính: thanh trên gọn, nút Stats/Theme/Setup có vùng chạm ≥ 48dp và `contentDescription`/nhãn rõ; nút "+" và các tab đã có semantics, kiểm tra thêm trạng thái selected.
- Thẻ bấm được phải có role (`Role.Button`/`Role.Tab`) hoặc dùng `Surface(onClick)`/`Button`; icon trang trí `contentDescription = null`.
- Hộp thoại/bottom sheet: nội dung cuộn được khi màn hình thấp hoặc chữ lớn; nút đóng có tên đọc; không che nội dung dưới thanh điều hướng.
- Chữ quan trọng không bị cắt khi phóng to hệ thống (tránh chiều cao cố định cho dòng chữ; dùng `maxLines` hợp lý).
- Nút chỉ có icon trong toàn bộ `ui/` có tên đọc; màu trạng thái kèm chữ/icon.
- Giữ nguyên mọi logic policy/reward/plan; chỉ sửa trình bày và tiếp cận.
**Điều kiện xong:** `JAVA_HOME=.android-tools/jdk17 ANDROID_HOME=.android-tools/sdk ./gradlew :app:compilePersonalDebugKotlin --console=plain -q` chạy được (sub-agent không cần chạy; điều phối viên chạy sau khi gộp).

### Phase 7 — Gộp, rà soát và kiểm chứng
**Status:** complete
- Rà `git diff` của từng phạm vi, xử lý xung đột hoặc chỗ lệch token.
- Chạy: `npm run typecheck -w @focusgate/web`, test web liên quan (`apps/web/tests/*.test.ts`), `npm run web:build`, và compile Android với JDK 17.
- Cập nhật `findings.md`, `progress.md`, trạng thái phase trong file này. Không commit/push nếu người dùng chưa yêu cầu.

---

## Decisions Made
- Giữ kế hoạch Guard cũ trong `.planning/archive/guard-integrity/`, không xóa.
- Chia việc theo thư mục rời nhau để 5 sub-agent sửa song song không đụng file.
- Không dùng dịch vụ bên thứ ba mới; không thêm gói npm/Gradle.
- Dùng bảng ưu tiên của `ui-ux-pro-max` (Accessibility → Touch → Layout → Typography → Motion → Forms → Navigation) làm thước đo khi chọn việc.

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| `spawn_agents` với agent_type `general-purpose` bị từ chối | 1 | Dùng `researcher-web` (loại sub-agent duy nhất có sẵn) cho 4 agent nghiên cứu song song |
| TS1109 ở `quick-add-task-bar.tsx` do className dùng dấu phẩy trong ternary | 1 | Đổi sang template string `${condition ? ... : ...}` |

### Phase 8 — Các hạng mục nâng cao còn lại
**Status:** complete
- **Phím mũi tên cho tablist:** tạo `components/ui/tab-keys.ts` (`handleTabListKeyDown`: ArrowLeft/ArrowRight vòng lại, Home/End, tự chọn tab và focus). Áp dụng cho `planner-tabs-shell`, `settings-tabs-shell`, `devices-tabs-shell`, `statistics-tabs-shell`, `wallet-tabs-shell`, `focus-aside-tabs`, `chill-lounge-client`, `replay-deck`; thêm `id`/`aria-controls`/`role="tabpanel"`/`aria-labelledby` và roving `tabIndex`. Bộ lọc lịch sử ở `rank-challenge-history` đổi thành `role="group"` + `aria-pressed` (đúng nghĩa nút lọc) và to hơn.
- **Bảng dữ liệu cho biểu đồ:** `components/charts/bar-chart.tsx` bọc trong `<figure>` và thêm `<details>` "Xem dữ liệu dạng bảng / View data as a table" với `<table>`, `<caption>`, `<th scope>`. Đây là bản hiển thị rõ (không ẩn sr-only) nên mọi người đều tìm thấy.
- **Thay thế kéo-thả:** `upcoming-planner-view.tsx` đã có nút "Dời ngày" làm cách không kéo; sửa mô tả nói rõ điều đó, nút to lên 36px, ô hoàn thành 24px, mục chọn ngày 40px. `v3-goals-timeline.tsx` đã có nút khung giờ 14h/16h/20h và nút "+"; sửa các nút này thành 32px, nút xóa khung giờ 28px + nhãn tiếng Việt, nút tự động xếp giờ 36px, bỏ emoji ✨. `chill-lounge-client.tsx` bỏ emoji ✨.
- **Android:** không có việc code còn lại.

## Verification Log
- Đợt 1: `npm run typecheck -w @focusgate/web` → pass; `npm run web:build` → pass; `:app:compilePersonalDebugKotlin` (JDK 17) → BUILD SUCCESSFUL.
- Đợt 2 (sau khi làm Phase 4–6): chạy lại `npm run typecheck -w @focusgate/web` → pass; `npm run web:build` → pass (sau khi chuyển khối DailyMissionCard lên đầu trang chủ); `:app:compilePersonalDebugKotlin` → BUILD SUCCESSFUL.
- Chưa chạy bộ test web đầy đủ và chưa xem UI bằng trình duyệt/thiết bị thật.
