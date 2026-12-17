# Minh chứng kiểm thử Alloca

CI của [PR 26 sau khi hợp nhất](https://github.com/ChefNguyen/Alloca/actions/runs/49981993969) chạy trên `main` tại `0ff5d9b9c7fd8089947ba4d2e93c744a1a34a75e` ngày 17/12/2026. Surefire có 487 ca đạt, 1 bỏ qua. Cả 63 ca Failsafe đều đạt, gồm 9 ca BookingIdempotencyIT. Node đạt 35, Vitest đạt 49 và Worker đạt 4.

Ảnh trong `Images/evidence` chụp cửa sổ Terminal với GitHub CLI, trích đoạn log CI, kết quả Newman, truy vấn dữ liệu SpringDoc và CSV do JaCoCo xuất.

Mã nguồn dùng để đo JaCoCo, chạy Postman và lấy hợp đồng SpringDoc lấy từ `develop` tại `0955bc9a98df066047ee742479b618d52958da62`.

- [GitHub Actions CI](https://github.com/ChefNguyen/Alloca/actions/runs/49782563095) chạy ngày 16/12/2026. Surefire ghi 463 ca đạt, 1 ca bỏ qua. Failsafe ghi 54 ca đạt. Frontend đạt 34 ca Node và 47 ca Vitest. Worker đạt 4 ca.
- [GitHub Actions phát hành bản demo](https://github.com/ChefNguyen/Alloca/actions/runs/49783347083) chạy từ `main` tại `2a574d462725e6b71f80127fb4ee11a2ce299ef8`.
- `booking-service-coverage.json` chứa số dòng và nhánh có bao phủ, trích từ kết quả JaCoCo 0.8.13 khi chạy Surefire ngày 17/12/2026.
- `schedule-conflict-result.json` ghi lại kết quả đã lược bỏ token của lần chạy Newman 6.2.1, cùng phần hợp đồng SpringDoc cho endpoint lịch hoạt động.

## Chạy lại ca sửa lịch

1. Khởi động backend với PostgreSQL dành riêng cho kiểm thử. Chạy `backend/scripts/run-dev-seed.sh` trên cơ sở dữ liệu đó.
2. Import collection và tệp môi trường Postman trong thư mục này. Đặt `baseUrl` theo backend local, `origin` theo CORS của backend và điền `adminPassword` bằng mật khẩu của tài khoản seed tại máy.
3. Chạy collection theo thứ tự. Mỗi lần chạy tạo một tài nguyên và một booking trong cơ sở dữ liệu thử nghiệm. Kết quả mong đợi là 8 yêu cầu, 17 xác nhận đạt, trong đó thao tác sửa lịch trả 409.
