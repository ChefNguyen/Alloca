# Alloca

Alloca is a workspace resource and booking management application. The repository
contains a React frontend, a Spring Boot backend foundation, and the product
documents that define the team backlog, API contract, data model, and diagrams.

## Repository layout

- `frontend/` - React, TypeScript, Vite UI mock and future client application.
- `backend/` - Spring Boot scaffold for the module implementations in the sprints.
- `docs/` - Product, architecture, API, database, backlog, and diagram documents.
- `design.md` - UI design direction used for the frontend work.
- `AGENTS.md` - Repository conventions for coding assistants and contributors.

## Prerequisites

- Node.js 20 or later and npm.
- Java 17.

## Run locally

### One command from the repository root (Recommended)

Start both the backend (`http://localhost:8080`) and frontend (`http://localhost:5173`) together from the root directory:

```powershell
# PowerShell / Windows
.\dev.ps1
```

```bash
# macOS / Linux / Git Bash
./dev.sh
```

Or via root npm scripts:

```powershell
npm run dev           # both services
npm run dev:backend   # backend only
npm run dev:frontend  # frontend only
```

### Run services separately

#### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Use `npm run lint` and `npm run build` before opening a pull request.

#### Backend

```powershell
.\backend\mvnw.cmd -f .\backend\pom.xml spring-boot:run
```

The initial health check is available at `http://localhost:8080/actuator/health`.
Run backend verification with:

```powershell
.\backend\mvnw.cmd -f .\backend\pom.xml test
```

## Development accounts

Browser auth uses an in-memory access token and an HttpOnly refresh cookie.
See [cookie setup and verification](docs/specs/browser-auth.md). For local HTTP,
set `AUTH_COOKIE_SECURE=false` in the backend environment; production uses HTTPS
with `AUTH_COOKIE_SECURE=true`.

Demo accounts for local development and manual testing. The backend only
authenticates against the database, so seed them once after the first start:

```bash
./backend/scripts/run-dev-seed.sh
```

The script is idempotent: running it again resets these accounts to the values below. It reads
the connection from `backend/.env` (or `backend/env`) and never prints credentials.

| Role     | Username    | Password         | Department  |
|----------|-------------|------------------|-------------|
| ADMIN    | `admin`     | `Admin@12345`    | -           |
| MANAGER  | `manager1`  | `Manager@12345`  | Engineering |
| EMPLOYEE | `employee1` | `Employee@12345` | Engineering |
| MANAGER  | `manager2`  | `Manager@12345`  | Marketing   |
| EMPLOYEE | `employee2` | `Employee@12345` | Marketing   |
| MANAGER  | `manager3`  | `Manager@12345`  | Sales       |
| EMPLOYEE | `employee3` | `Employee@12345` | Sales       |

The basic seed adds three departments and two starter zones. To also populate the web demo, run:

```bash
./backend/scripts/run-dev-seed.sh --workspace
```

The workspace demo adds 22 resources across four zones, including a Studio Wing floor map.
In **Schedule**, filter the location to **Studio Wing** and choose tomorrow. Atlas has some
open slots, Juniper is booked all day, and Signal is free. Open an Atlas reservation to view
the floor map. **My Calendar**, **Bookings**, and **Analytics** also use the seeded history.
Sample room attendees use `@alloca.test` addresses with email delivery disabled. Running the
same command on a later date adds fixtures for the new date range and preserves existing bookings.

> These passwords are public. Use them only against a local or throwaway database and never
> seed them into a shared, staging or production environment. Seed data lives in
> [dev-seed.sql](backend/scripts/dev-seed.sql) and [report-demo-seed.sql](backend/scripts/report-demo-seed.sql).

## Booking verification

Use JDK 17, Node 24, Docker and PowerShell 7 for the full regression run. Windows uses installed Chrome. On Linux, install Chromium with `npx playwright install --with-deps chromium` from `frontend` first.

```powershell
.\backend\mvnw.cmd -f backend/pom.xml verify
npm --prefix frontend ci
npm --prefix frontend run build
pwsh -File scripts/test-booking-live.ps1 -Browser
```

The script uses a disposable PostgreSQL container on loopback, plus a local application server and Vite preview. It needs free ports 15436, 18083 and 15173. Add `-Benchmark` to measure dashboard reads against the local fixture.

Flyway V9 stores room guests in the same transaction as the reservation.

## Public availability

Run `node deploy/check-availability.mjs` with Node 24 for a read-only production check. The [scheduled workflow](.github/workflows/availability.yml) runs every ten minutes once present on the default branch with Actions enabled. It checks the SPA root and the expected JSON rejection from the protected resources endpoint. Three failed attempts fail the workflow. Delivery of failure notifications depends on GitHub Actions notification settings. This check does not verify database access or signed-in requests.

## Deploy trên AWS và Cloudflare

Xem [runbook](docs/architecture/aws-deployment.md) và [sơ đồ triển khai](docs/diagrams/deployment.mmd). Workflow [Deploy Alloca to AWS and Cloudflare](.github/workflows/deploy-aws.yml) phát hành Spring Boot lên EC2 và React lên Cloudflare Workers từ nhánh `main`.

## Team workflow

The backend is intentionally a scaffold. Implement each work item end to end:
read its acceptance criteria in `docs/backlog/`, follow the specifications and
OpenAPI contract in `docs/`, then add migration, API, domain logic, and tests in
the same pull request. Existing TODOs point to the relevant Sprint work items.

Do not commit `node_modules`, build output, Maven caches, local environment files,
or coding-agent state. The root `.gitignore` already excludes these paths.
