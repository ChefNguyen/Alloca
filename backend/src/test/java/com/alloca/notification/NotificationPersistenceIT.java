package com.alloca.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import com.alloca.common.exception.ApiException;
import com.alloca.auth.repository.UserRepository;
import com.alloca.auth.security.JwtService;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.http.MediaType;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import com.alloca.notification.service.NotificationQueryService;
import com.alloca.notification.service.ReminderWorker;
import com.alloca.notification.service.NotificationSettingsService;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(properties = {"spring.config.location=classpath:booking-integration-test.properties", "JWT_SECRET=notification-integration-secret-at-least-32-bytes", "alloca.reminders.enabled=false"})
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@Testcontainers
@AutoConfigureMockMvc
@Import(NotificationPersistenceIT.FixedClock.class)
class NotificationPersistenceIT {
    private static final Instant NOW = Instant.parse("2030-06-10T00:45:00Z");
    @Container @ServiceConnection static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");
    @TestConfiguration static class FixedClock { @Bean @Primary Clock testClock() { return Clock.fixed(NOW, ZoneOffset.UTC); } }
    @Autowired JdbcTemplate jdbc;
    @Autowired NotificationQueryService inbox;
    @Autowired NotificationSettingsService settings;
    @Autowired ReminderWorker worker;
    @Autowired MockMvc mvc;
    @Autowired JwtService jwt;
    @Autowired UserRepository users;
    private UUID owner, other, booking, notification;
    @BeforeEach void setup() {
        jdbc.execute("truncate notifications, notification_outbox, alerts, booking_status_history, bookings, resource_schedules, resources, zones, users, departments cascade");
        owner=UUID.randomUUID(); other=UUID.randomUUID(); booking=UUID.randomUUID(); notification=UUID.randomUUID(); UUID zone=UUID.randomUUID(), resource=UUID.randomUUID();
        jdbc.update("insert into users(id,username,email,password_hash,full_name,role) values (?,?,?,?,?,?)",owner,"owner","owner@example.invalid","hash","Owner","EMPLOYEE");
        jdbc.update("insert into users(id,username,email,password_hash,full_name,role) values (?,?,?,?,?,?)",other,"other","other@example.invalid","hash","Other","EMPLOYEE");
        jdbc.update("insert into zones(id,name,floor,building) values (?,?,?,?)",zone,"Zone","1","Building");
        jdbc.update("insert into resources(id,name,type,capacity,status,zone_id) values (?,?,?,?,?,?)",resource,"Room","ROOM",2,"AVAILABLE",zone);
        jdbc.update("insert into bookings(id,resource_id,user_id,created_by,start_time,end_time,created_at,updated_at) values (?,?,?,?,?,?,?,?)",booking,resource,owner,owner,java.sql.Timestamp.from(NOW.plusSeconds(900)),java.sql.Timestamp.from(NOW.plusSeconds(2700)),java.sql.Timestamp.from(NOW.minusSeconds(60)),java.sql.Timestamp.from(NOW.minusSeconds(60)));
        jdbc.update("insert into notifications(id,user_id,booking_id,event_type,dedup_key,title,message,is_read,created_at) values (?,?,?,?,?,?,?,false,?)",notification,owner,booking,"BOOKING_CONFIRMED","confirm","Title","Message",java.sql.Timestamp.from(NOW));
        jdbc.update("insert into app_settings(singleton_id,reminder_lead_minutes) values (1,15) on conflict(singleton_id) do update set reminder_lead_minutes=15, updated_by=null");
    }
    @Test void inboxIsScopedAndFirstReadTimeIsPreserved() {
        assertThat(inbox.list(owner,false,null,0,1,null).page().totalElements()).isEqualTo(1);
        assertThat(inbox.list(other,null,null,0,20,null).items()).isEmpty();
        assertThatThrownBy(() -> inbox.markRead(other,notification)).isInstanceOf(ApiException.class);
        assertThat(inbox.markRead(owner,notification).readAt()).isEqualTo(NOW);
        inbox.markAllRead(owner);
        assertThat(inbox.markRead(owner,notification).readAt()).isEqualTo(NOW);
    }
    @Test void reminderIsDurableAndIdempotent() {
        worker.process(booking); worker.process(booking);
        assertThat(jdbc.queryForObject("select count(*) from notifications where event_type='BOOKING_REMINDER'",Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select reminder_sent_at from bookings where id=?",java.sql.Timestamp.class,booking).toInstant()).isEqualTo(NOW);
    }
    @Test void realJwtHttpEnforcesOwnershipAndSettingsRoles() throws Exception {
        String ownerToken = jwt.generateAccessToken(users.findById(owner).orElseThrow());
        String otherToken = jwt.generateAccessToken(users.findById(other).orElseThrow());
        mvc.perform(get("/api/v1/notifications").header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].message").value("Message"))
                .andExpect(jsonPath("$.items[0].isRead").value(false));
        mvc.perform(patch("/api/v1/notifications/{id}/read", notification).header("Authorization", "Bearer " + otherToken))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/system/settings").header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isForbidden());
        mvc.perform(patch("/api/v1/notifications/{id}/read", notification).header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$.isRead").value(true));
    }
    @Test void legacyReadTimestampIsNotInvented() {
        jdbc.update("update notifications set is_read=true, read_at=null where id=?", notification);
        assertThat(inbox.markRead(owner, notification).readAt()).isNull();
    }
    @Test void settingsArePersisted() {
        assertThat(settings.updateReminderMinutes(30,owner)).isEqualTo(30);
        assertThat(settings.getReminderMinutes()).isEqualTo(30);
    }
}
