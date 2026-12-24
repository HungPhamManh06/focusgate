# Findings — Cải thiện UI/UX tổng thể Web + Android

## 1. Hiện trạng đã biết (từ lượt trước, commit 1e33100)
- Web đã có skip link, `:focus-visible` toàn cục, nhiều quy tắc `prefers-reduced-motion`, `viewportFit: "cover"` + `themeColor`, mobile nav có safe-area và vùng chạm 52px, menu theme điều khiển được bằng bàn phím, `html lang` đồng bộ theo ngôn ngữ.
- Android: `HomeScreen.kt` rất lớn (~5.4k dòng); dock dưới tự xử lý `navigationBarsPadding`; màu icon thanh hệ thống đã theo bộ màu; tab dưới và nút "+" đã có semantics; `targetSdk = 36`, `minSdk = 26`.
- Chưa kiểm tra bằng mắt trên trình duyệt hay thiết bị/emulator.

## 2. Điểm yếu UI/UX còn lại (giả thuyết cần sub-agent xác minh khi sửa)
- Web trang chủ (`app/(app)/page.tsx`) có rất nhiều thẻ (Guard, Accountability, Game Loop, Mood Recovery, Rank Pulse, Getting Started, Daily Mission, Wallet, Next Move, GateBuddy, Day Pulse tabs, Activity, AI Coach…) → dễ quá tải, khó tìm việc chính.
- Nhiều chữ cỡ 9.5–11.5px trong thẻ dữ liệu; một số nút chỉ có icon chưa rõ tên đọc; một số nút nhỏ hơn 44px trên mobile web.
- Một số ô nhập dùng cỡ chữ nhỏ (<16px) → iOS tự phóng to khi focus (chưa xử lý).
- Trạng thái trống/lỗi/tải ở từng thẻ chưa thống nhất; skeleton có thể không khớp bố cục.
- Android: thanh trên có 3 chip chữ nhỏ (Stats/Theme/Setup) có thể chật trên màn hình hẹp; nhiều thẻ/thành phần tự vẽ bằng `Box` + `clickable` chưa có role; sheet chưa chắc cuộn được khi chữ lớn; chữ trong dock 11sp, badge 9sp.

## 3. Gợi ý từ skill `ui-ux-pro-max` (đã chạy `--design-system`)
- Truy vấn: "habit focus productivity dashboard mobile" → Pattern: Product Demo + Features; Style: Flat Design (2D, rõ nét, ít bóng đổ, icon-heavy); Accessibility risk: low nhưng yêu cầu contrast 4.5:1, keyboard, visible focus, reduced motion.
- Palette gợi ý (tham khảo, KHÔNG áp đặt lên token hiện có): teal `#0D9488` chính, cam `#EA580C` CTA, nền `#F0FDFA`, chữ `#134E4A`. Sản phẩm đã có bộ token riêng (đỏ crimson, xanh lá espresso…) nên giữ token hiện có; chỉ mượn tinh thần "phẳng, ít trang trí, ưu tiên độ rõ".
- Typography gợi ý: Plus Jakarta Sans (không đổi font vì dự án đã dùng Inter + Newsreader có chủ đích).
- Bảng ưu tiên để chọn việc: 1 Accessibility (CRITICAL) → 2 Touch & Interaction (44px, 8px spacing, phản hồi khi bấm) → 5 Layout & Responsive → 6 Typography & Color (base 16px, line-height 1.5, không chữ <12px cho nội dung) → 7 Animation (reduced motion) → 8 Forms & Feedback → 9 Navigation (bottom nav ≤5, deep link, back rõ).

## 4. Ghi chú từ `references/pro-rules.md` (bản kiểm tra trước khi giao)
- Không dùng emoji làm icon cấu trúc (Android có vài chỗ dùng emoji trong nhãn — kiểm tra, không phá chuỗi nghiệp vụ).
- Vùng chạm ≥ 44pt iOS / ≥ 48dp Android; mở rộng vùng chấm khi icon nhỏ.
- Icon trang trí ẩn khỏi cây trợ năng; icon có nghĩa phải có tên đọc.
- Tương phản chữ ≥ 4.5:1 ở cả nền sáng và tối; viền/phân cách nhìn thấy ở cả hai chế độ.
- Nội dung cuộn không bị thanh cố định che; safe area cho header, tab bar, CTA dưới.
- Form: nhãn hiển thị, lỗi cạnh ô, giữ giá trị đã nhập khi lỗi, tóm tắt lỗi + focus ô lỗi đầu tiên khi gửi nhiều lỗi.

## 5. Cách chia việc song song (không chồng file)
| Sub-agent | Phạm vi file | Phase |
|---|---|---|
| Web-Shell | `components/shell/**`, `app/(app)/layout.tsx` | Phase 2 |
| Web-Forms | `app/(app)/tasks/**`, `settings/**`, `wallet/**`, `components/ui/**` (trừ theme-toggle) | Phase 3 |
| Web-Dashboard | `app/(app)/page.tsx`, `components/domain/**` (trừ rank/discover/relax), `app/(app)/loading.tsx`, `error.tsx` | Phase 4 |
| Web-Pages | `app/(app)/{planner,focus,rank,statistics,devices,discover,relax}/**`, `components/domain/{rank,discover,relax}/**` | Phase 5 |
| Android | `apps/android/.../ui/**`, `res/values/**` | Phase 6 |

Điều phối viên giữ: `apps/web/app/globals.css`, `apps/web/app/layout.tsx`, mọi thứ dưới `lib/**`, `app/api/**`, `supabase/**`.

## 6. Kết quả 4 sub-agent `researcher-web` (chạy song song)
- **Mobile Web UX:** `viewportFit: 'cover'` + `env(safe-area-inset-bottom)` cho thanh dưới; `scroll-padding-block`/`scroll-margin` cho thanh dính; 44px là mục tiêu khuyến nghị (AA chỉ bắt buộc 24px); drawer/palette nên là modal dialog có tên, bẫy Tab, Esc đóng, trả focus về nút mở (`trigger.isConnected`). Nguồn: W3C WCAG 2.2, WAI-ARIA APG Dialog, MDN env(), Next.js viewport.
- **Forms & Feedback:** nhãn hiển thị liên kết `htmlFor`/`id`; lỗi cạnh ô với `aria-invalid` + `aria-describedby`; tóm tắt lỗi `role="alert"` và focus vào đó hoặc ô lỗi đầu; nút gửi hiện trạng thái đang lưu và chặn gửi trùng; toast dùng `role="status"` (lỗi gấp dùng `alert`). Nguồn: W3C WAI tutorials notifications/labels, MDN status role.
- **Android Compose:** vùng chạm 48dp (`minimumInteractiveComponentSize` hoặc `sizeIn`); tab tự vẽ dùng `selectable(role = Role.Tab)` + `selected`/`stateDescription`; nút tự vẽ dùng `clickable(role = Role.Button)`; icon trang trí `contentDescription = null`; sheet dài nên cuộn (`LazyColumn`/`verticalScroll`); tránh chiều cao cố định cho chữ; targetSdk 35+ bắt buộc edge-to-edge, điều khiển màu icon thanh hệ thống bằng `WindowCompat.getInsetsController`. Nguồn: Android Developers Compose accessibility, Material3 ModalBottomSheet.
- **Dashboard hierarchy:** màn hình đầu trả lời "làm gì tiếp theo?", chi tiết ít dùng ẩn sau nút rõ ràng, mỗi thẻ một chủ đề, trạng thái trống/lỗi/tải phải nói lý do + hành động, chữ phụ ≥ 12sp trên Android và tương phản ≥ 4.5:1. Không có bằng chứng cho một số lượng thẻ tối đa cố định.
- Một agent gặp lỗi `web_search` do query quá 200 ký tự nhưng vẫn trả về checklist đầy đủ.

## 7. Đã triển khai trong phiên này
- Web: command palette (bẫy Tab, trả focus, nhãn ô tìm, nút đóng 40px, `aria-haspopup`/`aria-controls`), form nhiệm vụ (lỗi `role=alert`, nút đóng/sửa to hơn, nhãn Việt), quick-add (bỏ emoji, chip cao 32px, nút 40px, nhãn ô nhập), task row (vùng chấm hoàn thành rộng hơn, bỏ ▶, nhãn nút ưu tiên), toast (`role=status/alert`, nút đóng 36px, nhãn Việt), confirm dialog (nút đóng 40px), spend form (nút preset lớn hơn, lỗi cạnh nút gửi), settings (`aria-pressed`), tasks page (bỏ 🔁, bộ lọc 36px, `aria-current="true"`), error page (`role=alert`, nút 44px, chữ theo ngôn ngữ).
- Android: thêm `role = Role.Button` cho clickable tự vẽ ở 7 file UI, ô consent dùng `Role.Checkbox`.

## 8. Kết quả 4 sub-agent `researcher-web` đợt 2
- **Lịch & Planner:** nút tháng trước/sau có tên rõ, tiêu đề tháng `aria-live="polite"`; lưới lịch theo mẫu APG grid; SC 2.5.7 bắt buộc có cách không kéo-thả cho mọi thao tác kéo (ví dụ nút lên/xuống); tablist cần `role=tab` + `aria-controls` + `role=tabpanel` và điều hướng phím mũi tên; vùng chạm AA tối thiểu 24px, khuyến nghị 44px.
- **Focus timer:** đồng hồ dùng `role="timer"` + `aria-live="off"`, không đặt `polite` cho vùng đếm từng giây; thông báo mốc quan trọng bằng `role="status"` riêng; nút phải đổi nhãn Start/Pause/Resume; vòng tiến độ có `role=progressbar` + `aria-valuenow`; animation thở chỉ chạy khi không giảm chuyển động; Compose dùng `progressBarRangeInfo`.
- **Biểu đồ & thống kê:** biểu đồ tĩnh có `role="img"` + `aria-label` hoặc bảng dữ liệu kèm `<caption>`/`th scope`; không chỉ dùng màu; thẻ số liệu nên có tiêu đề thật; nhóm chọn kỳ có nhãn; Compose Canvas dùng `Modifier.semantics { contentDescription }`.
- **Android chữ lớn:** không cố định chiều cao cho chữ (dùng `heightIn(min=...)`); dock/nhãn cho phép xuống dòng tới 2 lần hoặc cắt bằng `TextOverflow.Ellipsis`; chip `Surface(onClick)` đã tự bảo đảm 48dp, có thể thêm `heightIn(min=48.dp)`; tab tự vẽ dùng `selectableGroup` + `Role.Tab` + `minimumInteractiveComponentSize`; emoji trang trí tách riêng với `hideFromAccessibility()`.
- Agent đã áp dụng: đồng hồ tối giản có `role=timer`; nhãn dock có ellipsis; tiêu đề GuardOffSheet bỏ emoji; các tablist hiện có đã đủ `role=tab`/`aria-selected` nhưng chưa có phím mũi tên và `aria-controls` (ghi vào tùy chọn).

## 9. Kết quả 3 sub-agent `researcher-web` đợt 3 & áp dụng
- **Tablist (APG Tabs):** `role=tablist` → `role=tab` (id + aria-controls) → `role=tabpanel` (id + aria-labelledby); roving tabindex (chỉ tab đang chọn `tabIndex=0`); ArrowLeft/ArrowRight vòng lại, Home/End; tự kích hoạt khi panel render ngay. Đã áp dụng qua `components/ui/tab-keys.ts`.
- **SC 2.5.7 Kéo-thả:** mọi thao tác kéo phải có cách bấm đơn không kéo (kỹ thuật G219: nút lên/xuống; lỗi F108 nếu thiếu); tên nút gồm tên mục + hướng; vẫn giữ kéo như phần thêm; thông báo vị trí mới qua vùng live polite. Planner đã có nút khung giờ/"Dời ngày" làm phương án thay thế; đã to hơn và nói rõ trong mô tả. Chưa thêm nút lên/xuống riêng vì các thao tác hiện tại là gán khung giờ/ngày chứ không phải đổi thứ tự.
- **Biểu đồ (W3C Complex Images + Tables):** bảng dữ liệu nên hiển thị công khai (details/summary), không ẩn sr-only; bảng có `<caption>`, `<th scope=col/row>`, giá trị `<td>`; không dùng `aria-describedby` cho bảng vì bị dồn thành một đoạn; giữ nút cột có `aria-label`. Đã thêm vào `bar-chart.tsx`.

## 10. Chưa làm / chưa kiểm chứng
- Chưa giảm mật độ thẻ trang chủ web (Phase 4 còn lại), chưa sửa planner/focus/rank/statistics/devices/discover/relax (Phase 5 còn lại), chưa thêm cuộn cho bottom sheet Android (Phase 6 còn lại).
- Chưa chạy bộ test web đầy đủ; chưa xem UI thật trên trình duyệt/emulator.
- Không có sub-agent lập trình nào (`general-purpose` không khả dụng); chỉ `researcher-web` chạy song song. Phần sửa code do điều phối viên thực hiện.
