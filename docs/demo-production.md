# Demo Alloca trên production

Mở [Schedule](https://alloca.hcmut.workers.dev/) bằng hai hồ sơ trình duyệt khác nhau cho Employee và Manager. Mở Admin bằng cửa sổ ẩn danh. Dùng tài khoản demo, không chiếu mật khẩu hoặc phần Authorization trong Network.

## Kịch bản 5 phút

1. **Employee Kỹ thuật · 60 giây.** Khi hết giờ, bấm **Find next available day**. Nếu còn giờ, chọn một ô xanh của Lotus B. Đặt 30 phút với tiêu đề dễ nhận diện, để trống Attendees. Mở My bookings, Details & history, sơ đồ 2D và chuông. Chỉ vào người tạo và người được đặt.
2. **Manager Kỹ thuật · 45 giây.** Trong My bookings chọn My department. Mở lượt vừa đặt. Chọn New reservation và chỉ vào Book for. Dùng lượt Bamboo A đã đặt hộ để giải thích tại sao người tạo và chủ lượt đặt khác nhau. Hủy riêng lượt vừa tạo ở bước 1, rồi tìm lại ngày đó ở Schedule để thấy ô trống trở lại.
3. **Admin · 45 giây.** Mở All bookings, rồi Administration → Resources & Schedules. Chỉ vào phòng ban, lịch hoạt động và ngưỡng của tài nguyên. Kể lại ca thử 409 khi thu hẹp giờ làm mất hiệu lực một lượt đã xác nhận. Không cần sửa lịch dùng chung.
4. **Hai yêu cầu tranh chỗ · 90 giây.** Chạy lệnh bên dưới. Đọc từng kết quả. Khi thầy cô hỏi sâu, mở BookingService.createBooking và ResourceRepository.findByIdForUpdate trong backend.
5. **Analytics · 60 giây.** So sánh Last 7 days của Admin với Manager. Nếu dữ liệu đã cũ, chọn Last 30 days. Kiểm tra một dòng Utilization by resource với Export CSV. Chỉ vào Capacity alerts. Manager Vận hành phụ trách Lotus C, Manager Kỹ thuật phụ trách Lotus B. Lịch sử đặt hộ theo phòng ban chủ lượt đặt, còn Analytics theo phòng ban của tài nguyên.

## Chạy từ thư mục gốc bằng Node.js 24

```powershell
node scripts/demo-booking-proof.mjs --live
```

Không có `--live` thì chỉ in lời nhắc tập nói. Lệnh trên dùng hai tài khoản demo Employee đã có trên máy và ô trống cuối cùng của Lotus B ngày mai theo giờ Việt Nam. Nếu đổi máy, đặt biến môi trường `ALLOCA_DEMO_ACCOUNTS` trỏ đến tệp JSON cục bộ ánh xạ tên hai tài khoản demo sang mật khẩu. Giữ tệp này ngoài Git. Nếu hết giờ trống hoặc thiếu tài khoản, lệnh dừng.

| Dấu hiệu | Lời trình bày |
|---|---|
| 201 và 409 | Hai nhân viên khác nhau cùng chọn một ô. Máy chủ khóa dòng tài nguyên rồi kiểm tra trùng lịch trong giao dịch. Khi giao dịch đầu hoàn tất, giao dịch còn lại thấy lịch đã bận. |
| 201, cùng ID, Idempotency-Replayed | Khi mạng chập chờn, trình duyệt gửi lại cùng nội dung và khóa. Máy chủ trả phản hồi cũ trong thời hạn 24 giờ của khóa theo người dùng và thao tác. |
| 422 | Khóa cũ được dùng cho nội dung đã thay đổi. Máy chủ từ chối để tránh nhầm thao tác. |
| 204 hai lần | Sau khi hủy và gửi lại yêu cầu hủy, lịch sử chỉ có một lần xác nhận và một lần hủy. |

Mỗi lần chạy thật tạo lịch sử và thông báo. Script tự hủy lượt vừa tạo. Nếu bị ngắt giữa chừng, tìm tiêu đề `[Demo] CO4029` kèm mã vừa in trong All bookings, kiểm tra đúng phòng, giờ và người đặt trước khi hủy. Không lặp lại liên tục để đo tải.

## Câu hỏi dễ gặp

- **Nếu đã có khóa chống gửi lại, tại sao còn cần khóa phòng?** Hai nhân viên tạo hai yêu cầu độc lập nên mỗi người có khóa riêng. Cả hai cùng tranh một tài nguyên, vì vậy máy chủ cần tuần tự hóa phần kiểm tra và ghi dữ liệu.
- **Tại sao đặt xong chưa thấy tỷ lệ tăng?** Last 7 days kết thúc trước hôm nay. Tỷ lệ bằng phút đặt hợp lệ trong kỳ chia phút hoạt động. Trạng thái hủy có trong Trends và bị loại khỏi tử số. Mẫu số bằng 0 cho N/A.
- **Tại sao vượt ngưỡng mà chưa có cảnh báo?** Job xét bảy ngày đã kết thúc lúc 00:05 giờ Việt Nam. Điều kiện là lớn hơn ngưỡng. Dòng vượt ngưỡng trên bảng có thể xuất hiện trước khi tạo cảnh báo OPEN.
- **Có thể kết luận từ 201/409 rằng đã quan sát khóa trên RDS?** HTTP cho thấy kết quả xử lý tranh chấp. Cơ chế khóa được đối chiếu ở mã nguồn qua PESSIMISTIC_WRITE. Quan sát khóa đang chờ trong PostgreSQL cần phép đo khác.
