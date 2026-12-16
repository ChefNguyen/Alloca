package com.alloca.config;

import com.alloca.analytics.controller.AnalyticsController;
import com.alloca.auth.controller.AuthController;
import com.alloca.auth.controller.DepartmentController;
import com.alloca.auth.controller.UserController;
import com.alloca.booking.controller.BookingController;
import com.alloca.booking.controller.BookingQueryController;
import com.alloca.floormap.controller.FloorMapController;
import com.alloca.notification.controller.NotificationController;
import com.alloca.notification.controller.NotificationSettingsController;
import com.alloca.resource.controller.ResourceController;
import com.alloca.resource.controller.ResourceScheduleController;
import com.alloca.resource.controller.ZoneController;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.junit.jupiter.api.Test;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.web.bind.annotation.RequestMapping;

import java.lang.reflect.Method;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class OpenApiConfigTest {

    private static final List<Class<?>> ACTIVE_CONTROLLERS = List.of(
            AuthController.class,
            UserController.class,
            DepartmentController.class,
            ZoneController.class,
            ResourceController.class,
            ResourceScheduleController.class,
            BookingController.class,
            BookingQueryController.class,
            AnalyticsController.class,
            NotificationController.class,
            NotificationSettingsController.class,
            FloorMapController.class
    );

    @Test
    void allocaOpenAPIConfiguresInfoAndBearerJwtSecurity() {
        OpenAPI openAPI = new OpenApiConfig().allocaOpenAPI();

        assertThat(openAPI.getInfo()).isNotNull();
        assertThat(openAPI.getInfo().getTitle()).isEqualTo("Alloca API");
        assertThat(openAPI.getInfo().getVersion()).isEqualTo("1.0.0");
        assertThat(openAPI.getInfo().getDescription()).isNotBlank();

        assertThat(openAPI.getSecurity())
                .anyMatch(req -> req.containsKey(OpenApiConfig.BEARER_AUTH_SCHEME));

        SecurityScheme scheme = openAPI.getComponents()
                .getSecuritySchemes()
                .get(OpenApiConfig.BEARER_AUTH_SCHEME);
        assertThat(scheme).isNotNull();
        assertThat(scheme.getType()).isEqualTo(SecurityScheme.Type.HTTP);
        assertThat(scheme.getScheme()).isEqualTo("bearer");
        assertThat(scheme.getBearerFormat()).isEqualTo("JWT");
    }

    @Test
    void allActiveControllersAndEndpointsHaveOpenApiAnnotations() {
        for (Class<?> controller : ACTIVE_CONTROLLERS) {
            assertThat(controller.isAnnotationPresent(Tag.class))
                    .as("Controller %s should declare @Tag", controller.getSimpleName())
                    .isTrue();

            for (Method method : controller.getDeclaredMethods()) {
                if (AnnotatedElementUtils.hasAnnotation(method, RequestMapping.class)) {
                    Operation op = method.getAnnotation(Operation.class);
                    assertThat(op)
                            .as("Endpoint %s.%s should declare @Operation", controller.getSimpleName(), method.getName())
                            .isNotNull();
                    assertThat(op.summary())
                            .as("Endpoint %s.%s @Operation summary should not be blank", controller.getSimpleName(), method.getName())
                            .isNotBlank();
                }
            }
        }
    }
}
