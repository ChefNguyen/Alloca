# Alloca diagrams

This directory contains the versioned Mermaid and editable draw.io diagrams for Alloca. The
business rules in [../business-rules.md](../business-rules.md) are canonical for
Phase 1 behavior; the API contract is `../api/openapi.yaml` and verification is
specified by `../test-plan.md`.

All HTTP examples use the `/api/v1` prefix. Business time is
`Asia/Ho_Chi_Minh`; API timestamps include an offset and responses are
normalized to UTC.

| Diagram | File | Purpose |
| --- | --- | --- |
| Use cases | [use-case.mmd](use-case.mmd) | Phase-1 actors, capabilities, and scope |
| System design | [system-design.mmd](system-design.mmd) | Application layers, durable notification handling, and integrations |
| RBAC overview | [rbac-overview.mmd](rbac-overview.mmd) | Role inheritance and owner-department authorization scope |
| Booking activity | [booking-activity.mmd](booking-activity.mmd) | Booking validation, row lock, and conflict decisions |
| Booking concurrency | [booking-concurrency-sequence.mmd](booking-concurrency-sequence.mmd) | Serializing simultaneous booking attempts |
| Authentication | [auth-sequence.mmd](auth-sequence.mmd) | Active-account checks and credential-version refresh invalidation |
| Notifications | [notification-sequence.mmd](notification-sequence.mmd) | Durable notifications, reminder catch-up, completion, and alert routing |
| Utilization alerts | [utilization-alert-flow.mmd](utilization-alert-flow.mmd) | Seven-completed-local-day calculation, active-alert lifecycle, and recipients |
| Floor map | [floor-map-flow.mmd](floor-map-flow.mmd) | Map configuration plus day/interval availability flow |
| Booking status | [booking-status-state.mmd](booking-status-state.mmd) | Phase-1 booking state transitions |
| Resource status | [resource-status-state.mmd](resource-status-state.mmd) | Resource suspension and safe soft deletion |
| Components | [component.mmd](component.mmd) | Logical application architecture |
| Data model | [erd.mmd](erd.mmd) | Persistent entities, deduplication, durable outbox, and settings |
| Deployment and CI/CD | [Mermaid source](deployment.mmd) | AWS and Cloudflare architecture and release flow |

## Key model constraints

- Booking intervals are 30-minute aligned, 30 minutes through 8 hours, on one
  local day, strictly future, and within 30 days. They must fit the current
  operating schedule and cannot overlap a `CONFIRMED` booking.
- A Manager's booking scope is the current department of the booking **owner**.
  Shared resources are bookable by all eligible users; a department-owned
  resource does not itself restrict who may book it.
- Day-map states are green (all valid slots free), yellow (some free), red (no
  valid slots), gray (suspended), and hidden for deleted resources. A selected
  interval is binary bookable/not bookable and must have at least 30 free
  minutes.
- Scheduler runs while EC2 is online. Its restart catch-up is
  idempotent: complete overdue bookings, send only eligible reminders within
  five minutes of due time, and evaluate only the current alert period.
- In-app confirmation and cancellation notifications are transactionally
  durable (or durable-outbox backed); optional email is sent only after commit.

## Deployment boundary

The [deployment runbook](../architecture/aws-deployment.md) covers configuration, release and rollback. The [previous CloudFront plan](aws-deployment.drawio) is retained for reference.

## Rendering and validation

To generate the two deployment diagrams as SVG and PNG, install Graphviz, then run:

```powershell
python -m pip install diagrams
python docs/tools/build_aws_diagrams.py
```

The script writes `alloca-aws-runtime` and `alloca-aws-cicd` to
`docs/diagrams/generated/`. The runtime diagram shows request routing through
Cloudflare and AWS. The CI/CD diagram shows the backend-first release and public
checks.

The script uses the infrastructure icons bundled with `diagrams`.
The [Cloudflare Workers](https://github.com/cloudflare/cloudflare-docs/blob/production/src/icons/workers.svg)
and [Cloudflare Tunnel](https://github.com/cloudflare/cloudflare-docs/blob/production/src/icons/tunnel.svg)
icons are from Cloudflare's documentation. SVG exports embed all icon images.

The Mermaid diagrams remain editable as `.mmd` source. If Mermaid CLI is available, render each file to validate syntax:

```powershell
Get-ChildItem docs/diagrams -Filter *.mmd | ForEach-Object {
  npx --yes @mermaid-js/mermaid-cli -c docs/diagrams/theme.json -i $_.FullName -o "$($_.FullName).svg"
}
```

Keep local Mermaid renders out of Git. The two deployment PNGs below are published copies for reading on GitHub.

## Sơ đồ triển khai

- [Hạ tầng vận hành](alloca-aws-runtime.png) cho thấy Cloudflare phục vụ React và chuyển API, ảnh sơ đồ tầng qua Tunnel tới AWS.
- [Luồng CI/CD](alloca-aws-cicd.png) cho thấy GitHub Actions phát hành backend lên ECR/EC2 trước, rồi phát hành Worker và kiểm tra URL công khai.

Xem [runbook AWS và Cloudflare](../architecture/aws-deployment.md) để biết cách vận hành và rollback. [Bản vẽ CloudFront](aws-deployment.drawio) mô tả phương án trước đây.

Để tạo lại ảnh, cài Graphviz (`dot`) và chạy từ thư mục gốc:

```powershell
python -m pip install diagrams==0.25.1
python docs/tools/build_aws_diagrams.py
```

Script tạo hai cặp SVG và PNG trong `docs/diagrams/generated/`. Khi sơ đồ thay đổi, chép hai PNG cần chia sẻ từ thư mục này sang `docs/diagrams/`. SVG chứa icon nhúng và có thể xuất riêng khi cần.

Các icon của AWS và một số dịch vụ khác đi kèm gói `diagrams`. Hai icon [Workers](https://github.com/cloudflare/cloudflare-docs/blob/production/src/icons/workers.svg) và [Tunnel](https://github.com/cloudflare/cloudflare-docs/blob/production/src/icons/tunnel.svg) lấy từ Cloudflare Docs.
