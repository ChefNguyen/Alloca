package com.alloca.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    public static final String BEARER_AUTH_SCHEME = "bearerAuth";

    @Bean
    public OpenAPI allocaOpenAPI() {
        return new OpenAPI()
                .info(new Info()
                        .title("Alloca API")
                        .version("1.0.0")
                        .description("""
                                Shared Resource Booking System (Alloca) REST API covering Auth & RBAC, \
                                Departments, Zones, Resources & Schedules, Bookings, and Analytics & Alerts. \
                                All response timestamps are ISO 8601 in UTC; business dates and schedules \
                                use Asia/Ho_Chi_Minh (UTC+07:00)."""))
                .addSecurityItem(new SecurityRequirement().addList(BEARER_AUTH_SCHEME))
                .components(new Components()
                        .addSecuritySchemes(BEARER_AUTH_SCHEME, new SecurityScheme()
                                .name(BEARER_AUTH_SCHEME)
                                .type(SecurityScheme.Type.HTTP)
                                .scheme("bearer")
                                .bearerFormat("JWT")
                                .description("JWT access token obtained from POST /api/v1/auth/login")));
    }
}
