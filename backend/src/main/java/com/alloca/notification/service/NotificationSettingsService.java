package com.alloca.notification.service;

import java.time.Clock;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationSettingsService {
    private final JdbcTemplate jdbc;
    private final Clock clock;

    public NotificationSettingsService(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public int getReminderMinutes() {
        return jdbc.queryForObject("select reminder_lead_minutes from app_settings where singleton_id=1", Integer.class);
    }

    @Transactional
    public int updateReminderMinutes(int minutes, UUID actorId) {
        int rows = jdbc.update("update app_settings set reminder_lead_minutes=?, updated_at=?, updated_by=? where singleton_id=1",
                minutes, java.sql.Timestamp.from(clock.instant()), actorId);
        if (rows != 1) throw new IllegalStateException("Application settings not found");
        return minutes;
    }
}
