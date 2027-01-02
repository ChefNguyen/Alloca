# Bộ dữ liệu demo Alloca

Bộ dữ liệu này tạo hai phòng ban, năm tài khoản theo ba vai trò, hai khu vực, sáu tài nguyên, 42 lịch hoạt động và 21 lượt đặt. Lịch đặt trải từ ngày mai đến bảy ngày sau ngày chạy, theo múi giờ `Asia/Ho_Chi_Minh`. Trong khoảng đó, **Lotus A** còn trống, **Lotus B** bận một phần và **Lotus C** kín giờ hoạt động.

## Chuẩn bị

- Chọn database demo đã chạy các migration Flyway của ứng dụng. Nên thử trên PostgreSQL cục bộ hoặc một database demo trống trước. Môi trường RDS của nhóm đã được seed trong lần bàn giao này.
- Với RDS private, mở [SSM port forwarding tới RDS](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-sessions-start.html#sessions-remote-port-forwarding) qua EC2. Cổng `15432` trên máy có thể chuyển tới cổng PostgreSQL `5432` trên RDS. DBeaver kết nối qua tunnel để xem dữ liệu RDS. Dùng cấu hình TLS với CA RDS theo [runbook](../architecture/aws-deployment.md).
- Chuẩn bị năm mật khẩu demo ngẫu nhiên và tạo năm bcrypt hash riêng, cost 12. Nạp hash vào các biến môi trường sau trong phiên shell dùng để chạy seed. Chia sẻ thông tin đăng nhập qua kênh riêng của nhóm.

| Tài khoản | Vai trò | Biến môi trường chứa hash |
| --- | --- | --- |
| `alloca_demo_admin` | Admin | `ALLOCA_DEMO_ADMIN_HASH` |
| `alloca_demo_eng_manager` | Manager Kỹ thuật | `ALLOCA_DEMO_ENGINEERING_MANAGER_HASH` |
| `alloca_demo_eng_employee` | Employee Kỹ thuật | `ALLOCA_DEMO_ENGINEERING_EMPLOYEE_HASH` |
| `alloca_demo_ops_manager` | Manager Vận hành | `ALLOCA_DEMO_OPERATIONS_MANAGER_HASH` |
| `alloca_demo_ops_employee` | Employee Vận hành | `ALLOCA_DEMO_OPERATIONS_EMPLOYEE_HASH` |

## Chạy và kiểm tra

Từ thư mục gốc, dùng `psql` 16+ với thông tin kết nối của môi trường đã chọn. Ví dụ PowerShell khi đã mở tunnel đến RDS và tải CA bundle:

```powershell
$env:PGHOST = '<RDS endpoint hostname>'
$env:PGHOSTADDR = '127.0.0.1'
$env:PGPORT = '15432'
$env:PGDATABASE = '<database name>'
$env:PGUSER = '<database user>'
$env:PGSSLMODE = 'verify-full'
$env:PGSSLROOTCERT = '<path to RDS CA bundle>'

psql -X -W -v ON_ERROR_STOP=1 -f backend/scripts/rds-demo-inventory.sql
```

`PGHOSTADDR` chọn địa chỉ tunnel, còn `PGHOST` giữ hostname RDS để xác thực chứng chỉ. Kiểm tra database, schema và số bản ghi trước khi chạy seed. Khi đã chọn đúng đích và được phép thêm dữ liệu, chạy:

```powershell
psql -X -W -v ON_ERROR_STOP=1 -f backend/scripts/rds-demo-seed.sql
psql -X -W -v ON_ERROR_STOP=1 -f backend/scripts/rds-demo-inventory.sql
```

Script seed chạy trong một transaction và dừng nếu trùng tên tài khoản, phòng ban hoặc campus demo. Nếu thấy lỗi, kiểm tra nguyên nhân trước khi chạy lại. Các booking có ngày cố định theo lần seed và sẽ hết hạn dần.

Dùng DBeaver hoặc `psql` để kiểm tra đúng hai zone của demo và số tài nguyên/lượt đặt theo zone:

```sql
SELECT z.name, count(DISTINCT r.id) AS resources, count(b.id) AS bookings
FROM zones z
JOIN resources r ON r.zone_id = z.id
LEFT JOIN bookings b ON b.resource_id = r.id
WHERE z.building = 'Alloca Demo Campus'
GROUP BY z.name
ORDER BY z.name;
```

Ngay sau khi seed, Lotus có 3 tài nguyên và 21 booking, Bamboo có 3 tài nguyên và 0 booking. Inventory chỉ đọc và còn giúp đối chiếu tổng số bản ghi của các bảng.

## Ảnh sơ đồ tầng

Đăng nhập với vai trò Admin và tải ảnh lên từng zone ở trang **Administration**. Như vậy backend cập nhật metadata zone và ghi ảnh vào nơi lưu trữ của môi trường.

- **Khu làm việc Lotus** dùng [lotus.png](../../backend/scripts/rds-demo-maps/lotus.png).
- **Khu cộng tác Bamboo** dùng [bamboo.png](../../backend/scripts/rds-demo-maps/bamboo.png).

Hai ảnh đều có kích thước 1440 × 900, khớp hệ tọa độ marker trong seed. Kiểm tra ảnh và vị trí marker trong giao diện sau khi tải.

## Thêm lịch đặt mẫu cho 30 ngày

Sau khi môi trường đã có phòng và tài khoản demo, dùng Node.js 24 và file JSON mật khẩu demo của nhóm. Lệnh gọi API của bản deploy. Chọn ngày bắt đầu theo giờ Việt Nam và thay `YYYY-MM-DD` bên dưới.

```bash
export ALLOCA_DEMO_ACCOUNTS=/path/to/accounts.json
node scripts/demo-schedule-seed.mjs --start YYYY-MM-DD
node scripts/demo-schedule-seed.mjs --start YYYY-MM-DD --apply
node scripts/demo-schedule-seed.mjs --start YYYY-MM-DD --verify
```

Lệnh đầu cho biết số lượt dự kiến và kiểm tra giờ hoạt động, giới hạn đặt trước và lịch trùng. Nếu ngày cuối vượt giới hạn 30 ngày tính đến giờ hiện tại, dùng `--days 29` hoặc chạy vào giờ muộn hơn. Dùng cùng ngày bắt đầu và số ngày để tiếp tục một lần chạy bị gián đoạn.

Lượt đặt có tiền tố `[Demo Schedule 30d]` trên Lotus B, Lotus C và Bamboo A. Lệnh áp dụng chỉ thêm lượt còn thiếu, giữ các lượt đã có kể cả lượt đã hủy. Xem [đặc tả seed lịch mẫu](../specs/monthly-schedule-demo.md).
