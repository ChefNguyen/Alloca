# Phát hành Alloca lên AWS và Cloudflare

Môi trường demo dùng EC2, ECR, RDS và S3 ở Sydney (`ap-southeast-2`). React được phát hành qua Workers Static Assets tại `https://alloca.hcmut.workers.dev`. Cloudflare cấp hostname và TLS cho URL này. [Sơ đồ triển khai](deployment.mmd).

## 1. Tài nguyên AWS

| Tài nguyên | Cấu hình demo |
| --- | --- |
| EC2 | Docker, AWS CLI v2, SSM Agent, Caddy, Mountpoint và `cloudflared`. Caddy nghe `127.0.0.1:8081`, Spring Boot nghe `127.0.0.1:8080`. Quản trị qua Session Manager. |
| RDS | PostgreSQL Single-AZ, cùng VPC, private. Rule TCP 5432 lấy nguồn từ security group của EC2. |
| ECR | Repository `alloca-backend`, tag immutable, giữ các image gần nhất để rollback. |
| S3 | Bucket ảnh private, Block Public Access bật. Chỉ lưu ảnh demo được phép hiển thị tại `maps/zones/*`. |

EC2 cần quyền pull ECR, nhận SSM, và quyền `s3:PutObject`/`s3:DeleteObject`/`s3:GetObject` giới hạn vào `maps/zones/*`. Cấp thêm `s3:ListBucket` trên bucket ảnh với điều kiện `s3:prefix` là `maps/zones/` hoặc `maps/zones/*`. Mountpoint và backend lấy credential từ instance role qua IMDSv2. Security group không cần rule inbound cho Caddy hoặc Tunnel. Mạng EC2 phải cho phép kết nối outbound tới Cloudflare trên cổng 7844.

## 2. Caddy và ảnh S3

1. Cài [Caddy](https://caddyserver.com/docs/install) và [Mountpoint](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mountpoint-installation.html). Tạo thư mục `/srv/alloca/maps`, rồi thêm dòng sau vào `/etc/fstab` với tên bucket thực tế:

   ```fstab
   s3://<floor-map-bucket>/maps/zones/ /srv/alloca/maps mount-s3 _netdev,nosuid,nodev,nofail,ro,allow-other,region=ap-southeast-2 0 0
   ```

2. Chạy `sudo systemctl daemon-reload` và `sudo mount /srv/alloca/maps`. Xác nhận `sudo -u caddy ls /srv/alloca/maps` đọc được mount.
3. Đặt [Caddyfile](../../deploy/aws/Caddyfile) tại `/etc/caddy/Caddyfile`, chạy `sudo caddy validate --config /etc/caddy/Caddyfile`, rồi khởi động Caddy. `/api/*` giữ nguyên path khi proxy tới Spring Boot. `/maps/zones/*` bỏ tiền tố khi đọc Mountpoint. Path ảnh ngoài tiền tố đó trả 404.

## 3. Workers VPC, Tunnel và hostname

1. Trong tài khoản Cloudflare của nhóm, đăng ký subdomain `workers.dev`. Tạo remotely-managed tunnel `alloca-ec2` và một Workers VPC HTTP Service tên `alloca-ec2-http`, dùng tunnel đó để tới `127.0.0.1:8081`.
2. Cài [cloudflared](https://developers.cloudflare.com/tunnel/downloads/) trên EC2. Lưu tunnel token trong Parameter Store dưới dạng `SecureString`. Cấp EC2 quyền `ssm:GetParameter` cho đúng parameter và đọc token vào `/etc/cloudflared/alloca-token` với quyền `0600`, chủ sở hữu root. Cài [systemd unit](../../deploy/cloudflare/alloca-cloudflared.service) để duy trì kết nối private cho Worker.
3. Dùng service ID làm `CLOUDFLARE_VPC_SERVICE_ID`. [Cấu hình Worker](../../deploy/cloudflare/wrangler.json) dùng Static Assets cho frontend và chuyển riêng `/api`, `/api/*`, `/maps`, `/maps/*` tới VPC Service. API trả `Cache-Control: no-store`. URL ảnh giữ cùng origin với frontend.

Workers VPC hiện là beta và miễn phí trong giai đoạn beta. Kiểm tra [hạn mức Workers](https://developers.cloudflare.com/workers/platform/limits/) và [giá Workers VPC](https://developers.cloudflare.com/workers-vpc/platform/pricing/) trước khi chọn gói hoặc triển khai ngoài phạm vi demo.

## 4. Spring Boot và GitHub Actions

Tạo `/etc/alloca/backend.env` từ [file mẫu](../../deploy/aws/backend.env.example) với quyền `0600`. Đặt `CORS_ALLOWED_ORIGINS` và `ALLOCA_VIEWER_ORIGIN` thành URL HTTPS chính xác của Worker. Bật secure cookies. Lưu [RDS CA bundle](https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem) tại `/etc/alloca/rds-global-bundle.pem` và dùng JDBC `sslmode=verify-full`.

GitHub environment `aws-demo` chỉ cho `main` deploy. Role AWS tin cậy audience `sts.amazonaws.com` và subject `repo:ChefNguyen@153198803/Alloca@1417189174:environment:aws-demo`. Để kiểm tra định dạng hiện hành, chạy `gh api repos/ChefNguyen/Alloca/actions/oidc/customization/sub --jq .sub_claim_prefix` và thêm `:environment:aws-demo` vào giá trị trả về. Quyền role giới hạn vào repository ECR, instance EC2 và tài liệu SSM `AWS-RunShellScript` dùng trong workflow. Tạo API token Cloudflare giới hạn vào tài khoản chứa Worker, có quyền Workers Scripts (Edit), Account Settings (Read) và Connectivity Directory Bind. Lưu vào GitHub environment secret `CLOUDFLARE_API_TOKEN`.

| Tên | Giá trị |
| --- | --- |
| `AWS_REGION` | `ap-southeast-2` |
| `AWS_ROLE_ARN` | ARN role OIDC |
| `ECR_REPOSITORY` | `alloca-backend` |
| `EC2_INSTANCE_ID` | Instance chạy SSM |
| `EC2_PLATFORM` | `linux/amd64` cho t3 hoặc `linux/arm64` cho t4g |
| `CLOUDFLARE_ACCOUNT_ID` | ID tài khoản Cloudflare |
| `CLOUDFLARE_VPC_SERVICE_ID` | ID của `alloca-ec2-http` |
| `CLOUDFLARE_API_TOKEN` (secret) | Token phát hành Worker |

Chạy [Deploy Alloca to AWS and Cloudflare](../../.github/workflows/deploy-aws.yml) từ `main`. Workflow kiểm tra backend, frontend và Worker, rồi phát hành image ECR theo SHA, cập nhật backend bằng SSM và deploy Worker cùng frontend lên Cloudflare. Cuối cùng, workflow kiểm tra trang đầu, tải trực tiếp trang đặt chỗ và xác minh API trả HTTP 401 khi chưa đăng nhập.

## 5. Nghiệm thu và rollback

- Kiểm tra URL gốc, reload trang sâu, API chưa đăng nhập trả 401, đăng nhập và refresh cookie, đặt phòng, upload và xem lại ảnh sơ đồ.
- Kiểm tra schema Flyway trên RDS, kết nối Tunnel sau reboot và ảnh bên trong Mountpoint vẫn đọc được.
- Nếu bản backend không khởi động, `deploy-backend.sh` khôi phục container trước đó. Khi rollback cả hai phần, chọn image ECR tương thích với schema hiện tại và phiên bản tương ứng của Worker trên Cloudflare.
- Khi dừng EC2, các endpoint API, ảnh và scheduled jobs tạm dừng. Frontend tĩnh vẫn được Cloudflare phục vụ.

## 6. Vận hành môi trường demo

Các cấu hình bên dưới được đặt trực tiếp trên AWS và EC2. Workflow phát hành cập nhật image và Worker. Nó không tạo các tài nguyên hoặc áp dụng lại các thiết lập vận hành này.

| Hạng mục | Cấu hình đã thực hiện | Cách kiểm tra |
| --- | --- | --- |
| EC2 | 1 GiB swap, khai báo trong `/etc/fstab` để tự bật lại khi khởi động | Qua Systems Manager, chạy `swapon --show` và `free -h`. |
| RDS | Bật deletion protection và giữ automated backups trong 7 ngày | Trong RDS, xem cấu hình instance và khoảng thời gian khôi phục. Đã thử point-in-time restore sang instance tạm và xóa instance thử sau khi kiểm tra. Khi cần phục hồi, tạo instance mới, kiểm tra dữ liệu rồi mới đổi endpoint ứng dụng. |
| ECR | Quét image khi push. Lifecycle policy dọn image untagged sau 14 ngày | Trong ECR, xem image scan và Lifecycle policy của `alloca-backend`. Giữ tag SHA cần cho rollback. |
| CloudWatch và SNS | EC2 status check gửi cảnh báo qua SNS | Xem alarm và subscription trong AWS. Người nhận đã xác nhận subscription và nhận email test từ SNS. Email test xác nhận đường gửi thư. |

Cảnh báo EC2 theo dõi trạng thái máy ảo. Kiểm tra HTTP từ bên ngoài và mã hóa ổ EBS gốc vẫn là các mục chưa triển khai tại lần bàn giao này.

### Khi đổi hostname Worker

1. Cập nhật URL smoke test trong [workflow phát hành](../../.github/workflows/deploy-aws.yml).
2. Trên EC2, đặt `CORS_ALLOWED_ORIGINS` và `ALLOCA_VIEWER_ORIGIN` trong `/etc/alloca/backend.env` theo URL HTTPS mới. Chạy lại quy trình deploy backend để container đọc các giá trị mới.
3. Kiểm tra trang chủ, gọi `/api/v1/auth/me` khi chưa đăng nhập để thấy HTTP 401 và đăng nhập từ hostname mới để tạo lại phiên. Cập nhật runbook và sơ đồ sau khi xác nhận.

[Workflow run xác nhận domain hiện tại](https://github.com/ChefNguyen/Alloca/actions/runs/48960715551).

## Lịch mời khách và kiểm tra dịch vụ

Flyway áp dụng V9 khi backend khởi động. Migration tạo bảng riêng cho khách mời và trạng thái gửi. Giữ bảng khi quay lại bản cũ.

Cấu hình đồng thời năm secret trong GitHub Environment `aws-demo` để bật gửi thư. Dùng `SPRING_MAIL_HOST`, `SPRING_MAIL_PORT` (thường là 587), `SPRING_MAIL_USERNAME`, `SPRING_MAIL_PASSWORD` và `ALLOCA_INVITATIONS_FROM` (địa chỉ được phép gửi). Máy chủ phải hỗ trợ STARTTLS có xác thực. Nếu thiếu một phần cấu hình, workflow dừng trước khi thay container. Khi không có cả năm secret, Docker dùng cấu hình gốc trên EC2.

Chạy lại Deploy Alloca to AWS and Cloudflare sau khi cập nhật secret. Khóa riêng tạm nằm trên EC2. Runner dùng chứng thư công khai để mã hóa cấu hình trước khi chuyển qua SSM. Docker nạp cấu hình lúc tạo container, file tạm được xóa sau khi deploy. Bản mới kiểm tra kết nối SMTP lúc khởi động. Nếu khởi động thất bại, kiểm tra trạng thái rollback trước khi thử lại. Không đưa thông tin đăng nhập vào log. Đặt phòng khi chưa bật SMTP sẽ không gửi bù.

Workflow Public availability kiểm tra trang chủ và phản hồi từ chối truy cập API mỗi 10 phút. Bật thông báo GitHub Actions để nhận lỗi. Kiểm tra này không đăng nhập hay truy vấn dữ liệu đặt phòng.
