# Kịch bản bảo vệ Alloca
Giai đoạn 1  /  Kịch bản 8 phút  /  Báo cáo tr. 1–3, 71–77, 94 và 104–108

> “Thưa thầy cô, một nhóm sáu người cần phòng họp trong một giờ. Hai nhân viên cùng nhìn thấy một phòng trống. Nếu cả hai cùng xác nhận, ai sẽ được sử dụng phòng? Nhóm em sẽ dùng tình huống này để trình bày cách Alloca quản lý tài nguyên dùng chung.”

## Nhịp trình bày

**00:00–00:35   |   Bài toán.** Mở Schedule. Nêu ba loại tài nguyên gồm phòng họp, bàn làm việc và thiết bị. Chọn phòng họp làm ví dụ xuyên suốt.

**00:35–01:50   |   Tìm và đặt phòng.** Lọc theo ngày và sức chứa. Mở cùng một giờ ở hai phiên. Xác nhận ở phiên A. Chỉ vào trạng thái và giờ đã đặt.

**01:50–03:05   |   Xử lý trùng lịch.** Xác nhận ở phiên B. Đọc thông báo, rồi mở Hình 70. Giải thích vì sao chỉ một yêu cầu có thể thành công khi nhiều người đặt cùng giờ.

**03:05–04:20   |   Theo dõi và hủy.** Quay lại A. Xem thông báo, lịch sử và vị trí phòng nếu có. Hủy trước giờ bắt đầu. Kiểm tra ô giờ đã mở lại.

**04:20–05:30   |   Quản lý và quản trị.** Chỉ ra sự khác nhau giữa người tạo và chủ lượt đặt. Dùng Hình 51 và 68 để giải thích cách bảo vệ lượt đã xác nhận khi đổi giờ mở cửa.

**05:30–06:30   |   Báo cáo.** Mở Analytics. Chọn một phòng trong kỳ có dữ liệu. Giải thích tỷ lệ bằng số phút, chỉ ra một quyết định quản lý có thể đưa ra.

**06:30–08:00   |   Kiến trúc và kết luận.** Theo Hình 62, mô tả một yêu cầu từ trình duyệt đến cơ sở dữ liệu. Kết thúc bằng kết quả kiểm thử và giới hạn đo lường.

## Lời kết

> “Trong thử nghiệm 20 yêu cầu cùng đặt một phòng vào cùng thời điểm, hệ thống chỉ ghi một lượt. Người quản lý còn xem được tỷ lệ thời gian phòng đã được đặt trong giờ mở cửa. Muốn biết có người thực sự đến sử dụng phòng hay không, nhóm em cần bổ sung dữ liệu check-in ở giai đoạn sau.”

**Nếu chỉ có 3 phút.** Dành 30 giây nêu bài toán, 70 giây đặt và thử trùng, 45 giây giải thích Hình 70, 25 giây cho Analytics và 10 giây kết luận.

---

# Demo trực tiếp với hai nhân viên
Thao tác trên dữ liệu demo  /  Báo cáo tr. 71, 74–75, 78–83 và 106

## Trước khi chiếu

**Tách phiên đăng nhập.** Dùng một cửa sổ thường và một cửa sổ ẩn danh hoặc hai hồ sơ trình duyệt. Hai tab cùng hồ sơ có thể dùng chung cookie làm mới phiên. Đăng nhập sẵn bằng hai tài khoản nhân viên khác nhau.

**Chọn dữ liệu.** Ví dụ, chọn Lotus B nếu còn trống từ 09:00 đến 10:00 trong ngày làm việc kế tiếp. Chuẩn bị thêm một phòng dự phòng. Tên phòng và giờ chỉ là ví dụ. Nếu mỗi ô dài 30 phút, chỉnh End time thành 10:00 trong cả hai phiên.

## Ba thời điểm cần dừng để hội đồng quan sát

**1. Cả hai cùng thấy phòng trống.** Ở A và B, vào Schedule, chọn ngày, Resource type là Room, Capacity là 6 rồi Search. Nhấn dấu cộng của cùng một phòng, cùng giờ. Nhập Reservation title là “Họp nhóm A” và “Họp nhóm B”. Giữ cả hai biểu mẫu mở.

> “Ở bước này, cả hai nhân viên đều có thể chọn phòng. Việc chọn giờ chỉ điền sẵn biểu mẫu. Máy chủ sẽ kiểm tra lại khi em bấm xác nhận.”

**2. Chỉ A đặt được.** Bấm Confirm reservation ở A. Đợi thành công rồi sang B, giữ nguyên biểu mẫu đã mở và bấm xác nhận. Chỉ vào thông báo trùng giờ. Nếu cần, mở Network và lọc bookings để xem mã 409. Tránh chiếu token hoặc cookie.

> “B đang sử dụng thông tin đã cũ. Máy chủ kiểm tra lại khi ghi. Còn với nhiều yêu cầu đến đồng thời, đây là kết quả kiểm thử của nhóm.” Mở Hình 70 và chỉ vào dòng HTTP 201, HTTP 409 cùng số dòng booking, lịch sử và thông báo.

**3. Hủy xong, giờ trống trở lại.** Ở A, mở chuông và My bookings. Nếu cần, lọc theo ngày. Mở Details & history và 2D floor map nếu phòng có vị trí. Chọn Cancel reservation, nhập “Đổi lịch họp”, bấm Confirm cancellation. Mở lại lịch sử rồi quay về Schedule và tìm lại đúng ngày.

> “Lịch sử giữ lại lần xác nhận và lần hủy cùng lý do. Một người khác có thể chọn lại khoảng giờ vừa được giải phóng.”

**Nếu B tự cập nhật trước khi gửi.** Chỉ ra ô giờ đã bận và mở Hình 70. Phân biệt thao tác tuần tự trên giao diện với kiểm thử đồng thời bằng phần mềm.

---

# Từ một lượt đặt đến báo cáo
Phân quyền, bản đồ và số liệu  /  Báo cáo tr. 71–77, 81–87, 104–105

## Manager được thao tác với ai?

**Thao tác.** Đăng nhập bằng tài khoản Manager có phòng ban. Trong My bookings, chuyển Scope từ My bookings sang My department. Chọn một lượt đặt hộ có sẵn hoặc mở New reservation và chỉ vào Book for. Có thể đóng biểu mẫu ngay sau đó.

> “Nếu quản lý đặt cho một nhân viên thì nhân viên là chủ lượt đặt, còn quản lý là người tạo. Hệ thống lưu cả hai để truy vết. Quyền đối với lượt đặt dựa trên phòng ban hiện tại của người được đặt.”

**Tình huống phản biện.** Nhân viên Engineering đặt phòng thuộc Marketing. Quản lý Engineering có thể quản lý lượt đặt của nhân viên mình. Tỷ lệ sử dụng phòng lại thuộc báo cáo của Marketing. Khi nhân viên chuyển phòng ban, quản lý cũ mất quyền xem chi tiết theo phạm vi cũ.

## Admin thay đổi lịch mở cửa thì sao?

**Mở Administration.** Users & Roles và Departments quản lý tài khoản, vai trò và phòng ban. Resources & Schedules quản lý tài nguyên và giờ hoạt động. Zones & Floor Maps cho phép đặt vùng phòng trên ảnh 2D. Chỉ xem cấu hình, tránh sửa dữ liệu dùng chung.

> “Một phòng mở từ 08:00 đến 12:00 và đã có người đặt từ 09:00 đến 10:00. Nếu chuyển lịch sang 13:00–17:00, lượt cũ sẽ nằm ngoài giờ. API trả 409 và giữ nguyên lịch sáng.” Dùng Hình 68 để chỉ kết quả đọc lại sau khi cập nhật thất bại.

## Manager có thể ra quyết định gì?

**Mở Analytics.** Chọn Last 7 days hoặc Last 30 days có dữ liệu. Đọc một dòng Utilization by resource, chỉ số phút hoạt động, số phút đã đặt và tỷ lệ. Chỉ vào xu hướng, phân bố trạng thái và Export CSV. Lượt đặt ngày mai nằm ngoài kỳ vừa qua.

**Ví dụ minh họa.** Hai phòng cùng được đặt 6 giờ. Phòng A mở 8 giờ nên tỷ lệ là 75%. Phòng B mở 12 giờ nên tỷ lệ là 50%. Có thể gợi ý chuyển một số cuộc họp sang B sau khi kiểm tra giờ trống và sức chứa.

**Cách tính.** Chỉ cộng phần thời lượng CONFIRMED và COMPLETED nằm trong kỳ. Loại CANCELLED. Không có phút mở cửa thì hiển thị N/A. Tỷ lệ chung bằng tổng phút đặt chia tổng phút mở cửa của các tài nguyên.

---

# Giải thích công nghệ qua một lần đặt
Kiến trúc và quyết định kỹ thuật  /  Báo cáo tr. 19–22, 71–77 và 94–98

## Bài nói khoảng một phút với Hình 62

> “Khi em nhấn xác nhận, giao diện React viết bằng TypeScript gửi yêu cầu đặt phòng. Cloudflare phục vụ giao diện web và chuyển yêu cầu API qua Tunnel đến EC2. Tại đây, Spring Boot xác thực người dùng, kiểm tra quyền và giờ mở cửa rồi làm việc với PostgreSQL trên RDS.”

> “Hai người có thể cùng thấy một phòng trống, nên máy chủ khóa bản ghi phòng trước khi kiểm tra trùng giờ. Khi giao dịch đầu hoàn tất, yêu cầu còn lại kiểm tra trên dữ liệu mới. Nếu đã trùng, máy chủ trả 409. Cách này giúp giữ lịch nhất quán ngay cả khi có nhiều người cùng thao tác.”

> “Lượt đặt, lịch sử và thông báo được lưu trong cùng giao dịch. Với ảnh mặt bằng, nhóm em dùng S3 và lưu tọa độ phòng theo ảnh gốc để người dùng tra vị trí.”

## Khi thầy cô hỏi sâu hơn

**Vì sao khóa phòng?** Khi phòng còn trống, chưa có dòng booking để khóa. BookingService dùng PESSIMISTIC_WRITE trên dòng tài nguyên có sẵn, tương ứng SELECT … FOR UPDATE. Các yêu cầu cùng phòng có thể phải chờ nhau, kể cả khác giờ. Các phòng khác có dòng khóa riêng.

**Điều kiện nào xác định trùng?** Hai khoảng giao nhau nếu giờ bắt đầu mới nhỏ hơn giờ kết thúc cũ và giờ kết thúc mới lớn hơn giờ bắt đầu cũ. Vì dùng khoảng nửa mở, 09:00–10:00 và 10:00–10:30 có thể nối tiếp.

**Nếu mạng mất ngay sau khi lưu?** Trình duyệt gửi lại cùng Idempotency-Key. Trong 24 giờ, cùng tài khoản, thao tác, khóa và nội dung thì máy chủ trả lại phản hồi gốc. Dùng lại khóa cho nội dung khác nhận 422. Yêu cầu độc lập vẫn phải qua kiểm tra trùng lịch.

**Phiên đăng nhập hoạt động thế nào?** Tài khoản nội bộ, mật khẩu băm BCrypt. Access JWT ở bộ nhớ trình duyệt trong 30 phút. Refresh JWT nằm trong cookie HttpOnly có hạn 7 ngày. Backend đọc trạng thái và quyền hiện tại từ cơ sở dữ liệu.

**Công nghệ hỗ trợ triển khai.** Vite đóng gói giao diện. Java 17 và Spring Boot 3.5.7 chạy trong Docker. Flyway quản lý phiên bản lược đồ PostgreSQL. GitHub Actions dùng OIDC để truy cập AWS, đẩy ảnh lên ECR và triển khai qua SSM.

---

# Tập trả lời phản biện
Che phần trả lời, tự nói trong 20 giây rồi đối chiếu  /  Báo cáo tr. 74–77 và 99–111

## Câu hỏi nghiệp vụ

**Có thể đặt bao lâu và khi nào được hủy?** Theo giờ Việt Nam, bắt đầu trong tương lai, tối đa 30 ngày tới, theo bước 30 phút. Một lượt kéo dài 30 phút đến 8 giờ, trong cùng ngày và trong giờ hoạt động. Chỉ được hủy lượt CONFIRMED trước giờ bắt đầu.

**Nếu quên hủy thì sao?** Tác vụ định kỳ rà soát các lượt đã đến giờ kết thúc và chuyển sang COMPLETED. Hệ thống cũng quét khi khởi động. Trạng thái này chỉ cho biết khoảng đặt đã kết thúc.

**Đúng 85% có cảnh báo không?** Với ngưỡng 85%, tỷ lệ phải cao hơn 85% mới phát cảnh báo. Hệ thống xét bảy ngày đã kết thúc, dùng ngưỡng riêng nếu có. Cảnh báo đang mở được cập nhật để tránh gửi lặp.

**Người tham dự có nhận email không?** Ở bản báo cáo, trường Attendees chỉ hỗ trợ nhập trên giao diện. Giai đoạn 1 có thông báo nội bộ. Email và SSO thuộc hướng phát triển sau. Tài khoản do quản trị viên cấp.

## Câu hỏi về bằng chứng

**Hai lần bấm có chứng minh xử lý đồng thời?** Hai phiên minh họa dữ liệu cũ. Kiểm thử đồng thời mới gửi 20 yêu cầu vào cùng phòng và khung giờ. Hình 70 ghi một mã 201, 19 mã 409, một booking, một dòng lịch sử và một thông báo.

**Nếu gửi lại yêu cầu tạo sau khi đã hủy?** Nếu khóa còn hạn và nội dung khớp, máy chủ phát lại phản hồi tạo ban đầu. Muốn biết trạng thái hiện tại, cần đọc chi tiết booking. Đây là lý do phản hồi cũ có thể vẫn ghi CONFIRMED.

**p95 dưới 11 ms có đúng trên AWS?** Báo cáo đo tại máy cục bộ với 10 người dùng ảo, 100 lượt và 300 yêu cầu. p95 tạo booking là 10,22 ms, danh mục 6,78 ms, lịch trống 5,57 ms. Kết quả này chưa bao gồm độ trễ mạng đến AWS.

**Đâu là hạn chế chính?** Chưa đo được số người đến phòng thực tế. Chưa kiểm chứng tải lớn trên môi trường triển khai. Có thể kiểm tra bằng dữ liệu check-in và một đợt đo tải có kiểm soát ở giai đoạn tiếp theo.

**Tự chấm.** Thử giải thích bằng lời vì sao phải khóa phòng, vì sao vẫn cần khóa chống gửi lặp và tại sao hai phòng cùng số giờ đặt có thể có tỷ lệ khác nhau.

---

# Kiểm tra trước giờ bảo vệ
Bản đối chiếu ngày 25/12/2026  /  Commit 9679f5d  /  Báo cáo tr. 98–107

## Chuẩn bị màn hình

**Trước 15 phút.** Kiểm tra đăng nhập, ngày giờ máy, kết nối và độ phóng đại khi chiếu. Mở sẵn hai phiên nhân viên và một phiên quản lý tách biệt. Có thể dùng ảnh báo cáo cho phần quản trị. Tắt thông báo cá nhân và đóng các tab có thông tin nhạy cảm.

**Trước 5 phút.** Chọn hai phòng có khung giờ dự phòng, một phòng có sơ đồ và một kỳ báo cáo có dữ liệu. Ghi lại tên phòng, giờ và tài khoản của từng vai. Để sẵn PDF minh chứng tại Hình 70, kiểm tra nút Mục lục.

**Sau buổi tập.** Hủy các lượt thử còn ở tương lai do mình vừa tạo. Với dữ liệu dùng chung, tránh sửa lịch hoạt động hoặc vô hiệu hóa tài khoản để minh họa lỗi.

## Phương án dự phòng

**Mạng chậm hoặc không đăng nhập được.** Nói rõ đang chuyển sang ảnh trong báo cáo. Dùng Hình 37 và 38 để minh họa thao tác đặt, Hình 45 và 42 cho thông báo và lịch sử, Hình 70 cho tranh chấp, Hình 44 cho báo cáo và Hình 62 cho kiến trúc.

**Ảnh và giao diện hiện tại khác nhau.** Báo cáo ghi nhận phiên bản ngày 20/12/2026. Các hình minh họa dùng nhiều phòng và ngày khác nhau. Nếu bản đang chiếu có thêm trường hoặc đổi bố cục, bám vào nghiệp vụ đã nộp. Bỏ trống Attendees.

## Những gì đã kiểm tra lại trên bản báo cáo

**Backend.** Maven verify thành công. Surefire có 487 ca đạt và 1 ca tạo dữ liệu thủ công được bỏ qua. Failsafe đạt 63/63, gồm 16 ca BookingConcurrencyIT và 9 ca BookingIdempotencyIT. Frontend đạt 35/35 ca Node và 90/90 ca Vitest. Bản build thành công.

**Trình duyệt.** Hai phiên Chrome với hai tài khoản thử trên máy cục bộ, phòng mẫu và ô 09:00 ngày kế tiếp. A nhận 201, B nhận 409 và thấy cảnh báo. A hủy, xem lịch sử chuyển trạng thái và thấy ô giờ trống trở lại.

**Kiểm thử HTTP riêng.** PostgreSQL 16 tạm thời. Có một lượt thành công và 19 xung đột trong 20 yêu cầu đồng thời. Các kiểm tra gửi lại, phân quyền, lịch, bản đồ và CSV đều đạt. Các số p95 ở trang 5 lấy từ báo cáo. Chưa đo lại k6 hoặc kiểm tra site công khai trong lần này.
