# GateBot trên web và Android

## Dùng thử

Mở GateBot và chọn **Trò chuyện với GateBot** trên web hoặc mở **GateBot** trong ứng dụng Android đã đăng nhập. Trên web có thể dùng Alt+A. Chọn nhiệm vụ ngay trong khung chat nếu có nhiều việc trùng tên.

| Lúc cần | Câu thử | Kết quả mong đợi |
| --- | --- | --- |
| Đầu ngày | Chào buổi sáng | Xem tiến độ và tối đa ba việc ưu tiên |
| Chọn việc | Lập kế hoạch hôm nay | Xem trước lịch phù hợp với thời gian còn lại rồi xác nhận để lưu Roadmap |
| Quá tải | Lập kế hoạch nhẹ hơn | Xem tối đa ba việc chưa xếp lịch |
| Bắt đầu | Tập trung 25 phút | Mở Studio ngay khi lệnh rõ ràng và chưa có phiên khác |
| Đổi việc | Tập trung đọc sách 15 phút | Kiểm tra tên việc, xác nhận lưu phiên cũ rồi mở phiên mới |
| Mất động lực | Mở Mood | Vào công cụ khởi động lại |
| Chia nhỏ | Chia nhỏ việc này | Xem các bước trước khi lưu |
| Cuối ngày | Tổng kết hôm nay | Xem phút tập trung và việc còn lại |
| Chuyển việc | Chuyển đọc sách sang mai | Xác nhận xếp lịch ngày mai và giữ lịch sử hôm nay |
| Cuối tuần | Tổng kết tuần | So sánh hai khoảng bảy ngày liên tiếp |

## Quyền riêng tư và đồng bộ

- Mặc định tắt đồng bộ hội thoại, AI đám mây và tên việc trên màn hình khóa. Bật đồng bộ để lưu các lượt chat mới. Mở Lịch sử trên thiết bị kia để tải lại cuộc trò chuyện.
- Khi tắt đồng bộ có thể giữ hoặc xóa lịch sử. Xóa hội thoại có thể xóa kèm ghi nhớ liên kết. Ghi nhớ độc lập được quản lý riêng trong Trí nhớ.
- Tùy chọn học thói quen dùng tổng hợp phiên hợp lệ trong bảy ngày. Gợi ý buổi tập trung dựa vào thời lượng khi có từ năm phiên. Có thể lưu rõ sở thích như “Tôi thích học buổi sáng” và sửa hoặc xóa sau đó.
- Chat riêng tư bỏ qua lịch sử và ghi nhớ. Chỉ gửi câu hỏi cho nhà cung cấp AI khi chọn dùng đám mây cho lượt đó. Nhận dạng giọng nói có thể dùng dịch vụ bên ngoài và có bước xin phép riêng. Những thay đổi đã xác nhận trong chat riêng tư vẫn được lưu vào tài khoản.
- Lời nhắc phụ thuộc hoạt động gần đây, giờ yên lặng, quyền thông báo và kết nối. Khi đang tập trung, GateBot hoãn lời nhắc. Chọn nhắc sau 15 phút cho phép nhắc lại từ thời điểm đó ở lần kiểm tra phù hợp tiếp theo. Android dùng WorkManager với chu kỳ nền 30 phút nên giờ hiện thực tế có thể muộn hơn.

## Kiểm tra trước khi phát hành

1. Áp dụng migration 0060 sau 0059 trên môi trường thử. Kiểm tra quyền tài khoản bằng `npm run db:verify`. API mới cần hàm `public.gatebot(jsonb)`.
2. Triển khai web có cả `/api/agent/companion` và `/api/agent/ai` trước khi phân phối APK. Giữ khóa AI ở máy chủ. Khi chưa cấu hình nhà cung cấp, các lệnh nội bộ vẫn chạy.
3. Chạy `npm run verify:all`. Trong `apps/android`, chạy `gradle testPersonalDebugUnitTest testManagedDebugUnitTest assemblePersonalDebug -PglassPreview=true`. Gói preview cài song song, dùng máy chủ đặt trong `AgentPreferences.DEFAULT_API_BASE_URL`.
4. Đăng nhập cùng tài khoản thử trên hai thiết bị. Bật đồng bộ, gửi tin, mở lịch sử, ghim, tìm kiếm và mở lại trên thiết bị kia. Kiểm tra tin riêng tư không xuất hiện. Thử xóa lịch sử khi một thiết bị mất mạng rồi kết nối lại.
5. Thử đổi việc và hủy, xác nhận hai lần, đổi thiết bị trước khi xác nhận và nhập thời lượng sai. Xác nhận chỉ có hiệu lực một lần trong năm phút. Kiểm tra phiên cũ được lưu đúng một lần. Nếu phiên mới gặp lỗi sau khi đã lưu, kiểm tra Studio trước khi thử lại.
6. Kiểm tra quyền micro, đọc phản hồi, khóa màn hình, widget, chặn ứng dụng và thông báo trên máy thật. Xác nhận tên nhiệm vụ được ẩn theo cài đặt. Kiểm tra khi phiên đang chạy và khi tắt lời nhắc trên từng bề mặt.
