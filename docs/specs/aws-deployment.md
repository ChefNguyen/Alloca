# Triển khai Alloca trên AWS

## Mục tiêu

Phát hành Alloca từ GitHub Actions lên AWS và truy cập ứng dụng qua URL `workers.dev` do Cloudflare cấp.

## Phạm vi

- Cloudflare Workers Static Assets phát hành bản React qua HTTPS. Worker chuyển API và ảnh qua Workers VPC và Tunnel tới Caddy trên loopback của EC2. Caddy proxy API tới Spring Boot và đọc ảnh từ S3 thông qua Mountpoint chỉ đọc.
- RDS PostgreSQL lưu dữ liệu. ECR lưu image backend. S3 private lưu ảnh. EC2 truy cập AWS bằng instance role.
- Workflow kiểm tra code, phát hành theo SHA qua GitHub OIDC và cập nhật EC2 qua Systems Manager.

## Ngoài phạm vi

- Thay đổi hợp đồng API hoặc chuyển dữ liệu ứng dụng sang nhà cung cấp khác.
- Email, nhiều instance backend và cơ chế chuyển vùng tự động.

## Tiêu chí nghiệm thu

- Sơ đồ draw.io và tài liệu kiến trúc mô tả cùng topology với cấu hình phát hành.
- Frontend tải được trang sâu. Login và refresh dùng cùng origin. API chuyển tiếp cookie và Bearer token với cache tắt. Asset frontend theo hash có thể cache dài hạn.
- Flyway chạy trên RDS qua JDBC TLS. Spring Boot ghi ảnh vào bucket private và Caddy đọc ảnh qua Mountpoint bằng IAM role.
- Build và test chạy trước phát hành. EC2 quay lại image trước nếu backend không khởi động. Cloudflare phát hành Worker và bộ frontend theo cùng một phiên bản.
- Kiểm tra từ URL Cloudflare gồm reload trang sâu, đăng nhập, đặt phòng và tải ảnh sơ đồ. Caddy và Spring Boot chỉ lắng nghe trên loopback.
