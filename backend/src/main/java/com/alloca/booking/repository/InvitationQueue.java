package com.alloca.booking.repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class InvitationQueue {
    private final JdbcTemplate db;

    public InvitationQueue(JdbcTemplate db) {
        this.db = db;
    }

    public record Delivery(UUID lease, UUID booking, String email, String room, String title,
                           Instant start, Instant end, boolean cancellation, int attempt) {}

    // A single statement leases one recipient. SMTP never holds a booking lock or JDBC connection.
    public Optional<Delivery> claim() {
        return db.query("""
                with candidate as (
                    select a.booking_id, a.email, b.start_time, b.end_time, b.purpose, r.name,
                           b.status = 'CANCELLED' as cancellation
                    from booking_attendees a
                    join bookings b on b.id = a.booking_id
                    join resources r on r.id = b.resource_id
                    where a.delivery_enabled and a.cancelled_at is null and a.attempts < 5
                      and a.next_attempt_at <= now() and b.start_time > now()
                      and ((b.status = 'CONFIRMED' and a.invited_at is null)
                        or (b.status = 'CANCELLED' and a.invited_at is not null))
                    order by a.next_attempt_at, a.booking_id, a.email
                    limit 1 for update of a skip locked
                )
                update booking_attendees a set lease_id = ?, attempts = attempts + 1,
                    next_attempt_at = now() + interval '2 minutes'
                from candidate c where a.booking_id = c.booking_id and a.email = c.email
                returning a.lease_id, a.booking_id, a.email, c.name, c.purpose,
                          c.start_time, c.end_time, c.cancellation, a.attempts
                """, (rs, row) -> new Delivery(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                rs.getString(3), rs.getString(4), rs.getString(5), rs.getTimestamp(6).toInstant(),
                rs.getTimestamp(7).toInstant(), rs.getBoolean(8), rs.getInt(9)), UUID.randomUUID())
                .stream().findFirst();
    }

    public void sent(Delivery item) {
        db.update("""
                update booking_attendees set
                    invited_at = coalesce(invited_at, now()),
                    cancelled_at = case when ? then now() else null end,
                    next_attempt_at = now(), attempts = 0, lease_id = null
                where booking_id = ? and email = ? and lease_id = ?
                """, item.cancellation(), item.booking(), item.email(), item.lease());
    }
}
