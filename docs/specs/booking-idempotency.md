# Feature Spec: HTTP `Idempotency-Key` cho luồng Booking

Tài liệu đặc tả tính năng **HTTP `Idempotency-Key` chuẩn** (theo `draft-ietf-httpapi-idempotency-key-header` & Stripe model) cho các thao tác ghi của module Booking trong Alloca.

---

## 1. Goal (Mục tiêu)

Đảm bảo các yêu cầu gửi lại (**retry**) của **cùng một client** do rớt mạng, timeout sau khi server đã commit, double-submit, hoặc 401 token-refresh retry đối với thao tác tạo/hủy booking luôn an toàn:
- Trả lại nguyên trạng kết quả gốc đã commit (**byte-for-byte snapshot replay**) kèm header `Idempotency-Replayed: true` thay vì tạo bản ghi trùng hoặc trả về `409 Conflict` giả.
- **Không thay thế** cơ chế **Pessimistic Locking (`SELECT ... FOR UPDATE` trên `resources`) + Overlap Validation** — hai cơ chế giải quyết hai bài toán độc lập và phối hợp với nhau (xem [`booking-and-time.md`](booking-and-time.md)).

---

## 2. In-Scope (Trong phạm vi)

- Hỗ trợ header tùy chọn (`Optional`) `Idempotency-Key` trên:
  - `POST /api/v1/bookings` (`operation = "POST /api/v1/bookings"`)
  - `POST /api/v1/bookings/{bookingId}/cancel` (`operation = "POST /api/v1/bookings/{id}/cancel"`)
- Validate định dạng header khi có mặt: khớp regex `^[A-Za-z0-9._:-]{1,128}$`; rỗng hoặc sai định dạng trả `400 Bad Request` (`VALIDATION_ERROR`).
- Cô lập theo phạm vi duy nhất `(actor_id, operation, idempotency_key)` trong bảng PostgreSQL `idempotency_keys` (Flyway `V8__idempotency_keys.sql`).
- Tính `request_hash` bằng **SHA-256** (64 ký tự hex) trên payload nghiệp vụ đã chuẩn hóa (**canonical fingerprint**):
  - `POST /api/v1/bookings`: `(resourceId, effectiveUserId = userId != null ? userId : actorId, startTime UTC ISO-8601, endTime UTC ISO-8601, normalizedPurpose)`
  - `POST /api/v1/bookings/{id}/cancel`: `(bookingId, normalizedReason)`
  - Chuẩn hóa chuỗi tùy chọn (`purpose`, `reason`): `trim()`, nếu rỗng → `null`.
- Thực thi trong **1 database transaction `READ_COMMITTED` duy nhất**:
  1. Xóa bản ghi đã hết TTL (`expires_at <= now`) cho `(actor_id, operation, idempotency_key)`.
  2. `INSERT INTO idempotency_keys (...) ON CONFLICT (actor_id, operation, idempotency_key) DO NOTHING`.
  3. Nếu `inserted == 1`: chạy nghiệp vụ `BookingService` (join cùng transaction, giữ nguyên `FOR UPDATE` resource + overlap check), rồi `UPDATE` snapshot (`response_status`, `response_location`, `response_body`, `completed_at`) và `COMMIT` nguyên tử.
  4. Nếu `inserted == 0`: đọc bản ghi đã commit — nếu khác `request_hash` trả `422 Unprocessable Entity` (`IDEMPOTENCY_KEY_REUSED`); nếu khớp `request_hash` replay nguyên snapshot kèm `Idempotency-Replayed: true`.
- Chỉ lưu snapshot khi giao dịch thành công (`201 Created` / `204 No Content`). Mọi lỗi `4xx`/`5xx` rollback toàn bộ transaction nên bản ghi idempotency tự biến mất và client có thể thử lại cùng key.
- TTL **24 giờ**, dọn lazy trong transaction và dọn định kỳ mỗi giờ theo batch 500 dòng (`IdempotencyKeyCleanupJob`, bật/tắt qua `alloca.idempotency.cleanup.enabled`).
- Cập nhật CORS (`allowedHeaders`: `Idempotency-Key`; `exposedHeaders`: `Location`, `Idempotency-Replayed`), OpenAPI (`docs/api/openapi.yaml`), và Frontend (`bookingApi.ts`, `BookingModal.tsx`, `MyBookings.tsx`).
- Hành vi Frontend khi lỗi:
  - Lỗi mạng (`status === 0`) hoặc `5xx`: **giữ nguyên** form (`start`/`end` trên `BookingModal`, dialog trên `MyBookings`) và **giữ nguyên `Idempotency-Key`** để user bấm thử lại gửi đúng key cũ.
  - Lỗi `4xx` (như `409`, `400`, `404`) hoặc khi user thay đổi bất kỳ input nào: reset lựa chọn/refresh availability (với create) và **xoay key mới**.

---

## 3. Out-of-Scope (Non-Goals — Ngoài phạm vi)

- Không thay thế hay nới lỏng `SELECT ... FOR UPDATE` trên `resources` hoặc `hasConfirmedConflict`.
- Không bắt buộc (`Required`) header `Idempotency-Key` ở Phase 1 để giữ tương thích ngược với client/script hiện hữu.
- Không lưu và replay các response lỗi (`4xx`/`5xx`).
- Không triển khai `Idempotency-Key` cho các endpoint ngoài Booking (như Auth, Resource, Zone, Notification) trong thay đổi này — tuy nhiên module `com.alloca.idempotency` được thiết kế đủ tổng quát để tái sử dụng về sau.
- Không đặt `SET LOCAL lock_timeout` riêng cho transaction idempotency; giữ cơ chế chờ mặc định của PostgreSQL đồng nhất với `FOR UPDATE` hiện tại.

### Ghi chú giới hạn vận hành
- Với cấu hình mặc định `DB_MAX_POOL_SIZE: 5` (`application.yml`), các request **trùng cùng `(actor_id, operation, idempotency_key)`** đến đồng thời sẽ giữ 1 DB connection chờ transaction đầu tiên commit/rollback trên unique index (tương đương hành vi chờ `FOR UPDATE` của các booking đồng thời hiện nay). Vì `NotificationService` chỉ ghi DB trong cùng transaction và không gọi mạng/email ngoài khi đang giữ lock, thời gian giữ connection chỉ kéo dài vài mili-giây.

---

## 4. Acceptance Criteria (Tiêu chí nghiệm thu)

- [ ] **AC-IDEM-01 (Tương thích ngược)**: Gọi `POST /api/v1/bookings` hoặc `POST /api/v1/bookings/{id}/cancel` không có header `Idempotency-Key` hoạt động y hệt trước đây và không ghi bảng `idempotency_keys`.
- [ ] **AC-IDEM-02 (Header không hợp lệ)**: Gửi `Idempotency-Key` rỗng, toàn khoảng trắng, dài > 128 ký tự hoặc chứa ký tự ngoài `[A-Za-z0-9._:-]` trả về `400 Bad Request` (`VALIDATION_ERROR`, `fieldErrors` chỉ rõ `Idempotency-Key`).
- [ ] **AC-IDEM-03 (Replay Create Booking)**: Gửi lại `POST /api/v1/bookings` cùng `Idempotency-Key` và cùng payload chuẩn hóa (bao gồm `userId: null` vs `userId: self`, `+07:00` vs `Z`, `purpose` có khoảng trắng đầu/cuối) trả về `201 Created`, cùng `Location`, cùng JSON body gốc, có header `Idempotency-Replayed: true`, và DB chỉ có duy nhất 1 booking, 1 status history, 1 confirmation notification.
- [ ] **AC-IDEM-04 (Snapshot byte-for-byte)**: Sau khi booking đã bị hủy (`CANCELLED`), retry `POST /api/v1/bookings` bằng key cũ (trong 24h) vẫn trả `201 Created` với snapshot `status: CONFIRMED` tại thời điểm tạo.
- [ ] **AC-IDEM-05 (Concurrent duplicate key)**: Gửi 10 request song song mang cùng 1 `Idempotency-Key` và cùng payload → chỉ 1 request tạo booking mới (không có `Idempotency-Replayed`), 9 request còn lại chờ trên unique index rồi replay `201 Created` với `Idempotency-Replayed: true` và cùng `booking.id`; DB chỉ có 1 booking.
- [ ] **AC-IDEM-06 (Payload mismatch)**: Dùng lại `Idempotency-Key` (còn hạn) cho payload hoặc `bookingId` khác trả về `422 Unprocessable Entity` (`IDEMPOTENCY_KEY_REUSED`), không chạy `BookingService`.
- [ ] **AC-IDEM-07 (Cô lập theo Actor & Operation)**: Hai user khác nhau dùng cùng chuỗi `Idempotency-Key` không ảnh hưởng lẫn nhau; cùng một user dùng cùng chuỗi key cho `create` và `cancel` độc lập theo `operation`.
- [ ] **AC-IDEM-08 (Rollback khi lỗi)**: Request tạo/hủy booking thất bại (`400`/`403`/`404`/`409`/`500`) rollback sạch dòng `idempotency_keys`; khi điều kiện hợp lệ lại, gửi lại chính key đó thành công `201`/`204`.
- [ ] **AC-IDEM-09 (Replay Cancel Booking)**: Gửi lại `POST /api/v1/bookings/{id}/cancel` cùng `Idempotency-Key` và cùng `reason` chuẩn hóa trả về `204 No Content` kèm `Idempotency-Replayed: true` (thay vì `409 BOOKING_CANNOT_BE_CANCELLED`), không ghi thêm history/notification.
- [ ] **AC-IDEM-10 (Cross-user concurrency giữ nguyên)**: Hai user khác nhau gửi hai `Idempotency-Key` khác nhau đặt cùng slot trùng giờ → đúng 1 `201 Created`, 1 `409 BOOKING_TIME_CONFLICT`.
- [ ] **AC-IDEM-11 (TTL & Cleanup)**: Key quá 24h (`expires_at <= now`) được thu hồi lazy khi gọi lại và được `IdempotencyKeyCleanupJob` xóa định kỳ theo batch 500.
- [ ] **AC-IDEM-12 (Frontend retry)**: Trên `BookingModal` và `MyBookings`, lỗi mạng (`status === 0`) hoặc `5xx` giữ nguyên lựa chọn & tái sử dụng đúng `Idempotency-Key` khi người dùng bấm thử lại; lỗi `4xx` hoặc thay đổi input xoay key mới.

