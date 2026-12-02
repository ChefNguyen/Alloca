# OpenAPI & Swagger Documentation Spec (ALC-61)

## 1. Goal & Why

Expose live, interactive **OpenAPI 3 + Swagger UI** documentation generated directly from the Spring Boot backend (`springdoc-openapi`) so that:
- Frontend and QA can inspect and test every implemented `/api/v1/**` endpoint with Bearer JWT authentication at `/swagger-ui/index.html`.
- API documentation stays synchronized with the actual controller signatures, validation rules, and DTOs (preventing drift against manual docs).

## 2. Scope

### In-Scope
1. Add `springdoc-openapi-starter-webmvc-ui` to `backend/pom.xml` (compatible with Spring Boot 3.5.7).
2. Add `com.alloca.config.OpenApiConfig` configuring API metadata (title, version, description, servers) and global `bearerAuth` HTTP JWT security scheme.
3. Permit Swagger/OpenAPI endpoints (`/swagger-ui/**`, `/swagger-ui.html`, `/v3/api-docs/**`) in `SecurityConfig` without relaxing authentication on any `/api/v1/**` route.
4. Annotate all active controllers with OpenAPI `@Tag` and `@Operation` (and `@SecurityRequirements` on public auth routes `/login`, `/refresh`, `/logout`):
   - `AuthController` (`Authentication`)
   - `UserController` (`Users`)
   - `DepartmentController` (`Departments`)
   - `ZoneController` (`Zones`)
   - `ResourceController` (`Resources`)
   - `ResourceScheduleController` (`Resources`)
   - `BookingController` (`Bookings` / `Resources`)
   - `BookingQueryController` (`Bookings`)
   - `AnalyticsController` (`Analytics` / `Alerts`)
   - Note: `NotificationController` and `FloorMapController` are currently scaffold stubs with no endpoints; they must be annotated when their endpoints are implemented (ALC-42..57).
5. Add unit/WebMvc tests verifying `OpenApiConfig` bean metadata/security scheme and that `/v3/api-docs` is accessible without a JWT while `/api/v1/**` remains protected.

### Out-of-Scope (Non-Goals)
- **No business logic, URL path, HTTP status, or DTO contract changes** to existing APIs.
- **No frontend code/SDK generation** from OpenAPI in this task.
- **No endpoint implementation** for `NotificationController` or `FloorMapController` stubs.
- **No removal** of the Phase 1 design contract in `docs/api/openapi.yaml`.

## 3. Team Conventions (For Future APIs)

Whenever a developer adds or modifies an endpoint in `backend/src/main/java/com/alloca/**/controller/`:
1. **Tag**: Every controller class has `@Tag(name = "...", description = "...")` matching the domain tags (`Authentication`, `Users`, `Departments`, `Zones`, `Resources`, `Bookings`, `Notifications`, `Floor Maps`, `Analytics`, `Alerts`).
2. **Operation**: Every handler method has `@Operation(summary = "...")` (and `description` when RBAC/scope rules matter, e.g. `ADMIN` vs `MANAGER`).
3. **Public routes**: Endpoints permitted without a Bearer token must declare `@SecurityRequirements` (empty) so Swagger UI does not send an unnecessary `Authorization` header.
4. **Verification**: Run `./backend/mvnw -f backend/pom.xml test` before opening a PR.

## 4. Acceptance Criteria

- [x] `springdoc-openapi-starter-webmvc-ui` added to `backend/pom.xml`.
- [x] `OpenApiConfig` defines API metadata and `bearerAuth` JWT scheme.
- [x] `SecurityConfig` permits `/swagger-ui/**`, `/swagger-ui.html`, and `/v3/api-docs/**`.
- [x] All 9 active controllers have `@Tag` and `@Operation` annotations.
- [x] Unit tests cover `OpenApiConfig` and Swagger endpoint security access.
- [x] `./backend/mvnw -f backend/pom.xml test` passes with 0 failures.
