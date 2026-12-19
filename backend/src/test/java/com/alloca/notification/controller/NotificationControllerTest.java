package com.alloca.notification.controller;

import static com.alloca.support.WebSecurityTestSupport.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.alloca.auth.security.JwtAuthenticationEntryPoint;
import com.alloca.auth.security.JwtAuthenticationFilter;
import com.alloca.auth.security.RestAccessDeniedHandler;
import com.alloca.common.dto.PageResponse;
import com.alloca.config.SecurityConfig;
import com.alloca.notification.service.NotificationQueryService;
import com.alloca.notification.service.NotificationSettingsService;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest({NotificationController.class, NotificationSettingsController.class})
@Import({SecurityConfig.class, JwtAuthenticationEntryPoint.class, RestAccessDeniedHandler.class})
class NotificationControllerTest {
    @Autowired MockMvc mvc;
    @MockitoBean NotificationQueryService notifications;
    @MockitoBean NotificationSettingsService settings;
    @MockitoBean JwtAuthenticationFilter filter;
    @BeforeEach void setup() throws Exception { passThrough(filter); }
    @Test void inboxRequiresAuthAndUsesCurrentPrincipal() throws Exception {
        mvc.perform(get("/api/v1/notifications")).andExpect(status().isUnauthorized());
        when(notifications.list(any(), eq(false), isNull(), eq(0), eq(20), isNull()))
                .thenReturn(new PageResponse<>(List.of(), new PageResponse.PageMetadata(0,20,0,0,true,true)));
        mvc.perform(get("/api/v1/notifications").with(employee()).param("read", "false"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.page.totalElements").value(0));
        verify(notifications).list(any(), eq(false), isNull(), eq(0), eq(20), isNull());
    }
    @Test void readAllIsScopedAndReturnsNoContent() throws Exception {
        mvc.perform(patch("/api/v1/notifications/read-all").with(employee())).andExpect(status().isNoContent());
        verify(notifications).markAllRead(any());
    }
    @ParameterizedTest
    @ValueSource(strings = {"1.9", "1440.9"})
    void fractionalReminderDoesNotChangeSettings(String minutes) throws Exception {
        mvc.perform(patch("/api/v1/system/settings").with(admin()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reminderMinutesBefore\":" + minutes + "}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        verifyNoInteractions(settings);
    }

    @Test void settingsRequireAdminAndValidateBounds() throws Exception {
        mvc.perform(get("/api/v1/system/settings").with(employee())).andExpect(status().isForbidden());
        mvc.perform(patch("/api/v1/system/settings").with(admin()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reminderMinutesBefore\":0}")).andExpect(status().isBadRequest());
        mvc.perform(patch("/api/v1/system/settings").with(admin()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reminderMinutesBefore\":1441}")).andExpect(status().isBadRequest());
        mvc.perform(patch("/api/v1/system/settings").with(admin()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reminderMinutesBefore\":15,\"extra\":true}")).andExpect(status().isBadRequest());
        when(settings.updateReminderMinutes(eq(1), any())).thenReturn(1);
        when(settings.updateReminderMinutes(eq(1440), any())).thenReturn(1440);
        mvc.perform(patch("/api/v1/system/settings").with(admin()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reminderMinutesBefore\":1}")).andExpect(status().isOk());
        mvc.perform(patch("/api/v1/system/settings").with(admin()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reminderMinutesBefore\":1440}")).andExpect(status().isOk());
        when(settings.updateReminderMinutes(eq(15), any())).thenReturn(15);
        mvc.perform(patch("/api/v1/system/settings").with(admin()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reminderMinutesBefore\":15}")).andExpect(status().isOk())
                .andExpect(jsonPath("$.reminderMinutesBefore").value(15));
    }
}
