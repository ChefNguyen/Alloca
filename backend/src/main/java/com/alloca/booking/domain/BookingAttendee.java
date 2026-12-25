package com.alloca.booking.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Embeddable
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class BookingAttendee {
    @Getter
    @Column(nullable = false, length = 254)
    private String email;

    // Flyway V9 requires this column for new rows. Guest storage leaves delivery disabled.
    @Column(name = "delivery_enabled", nullable = false)
    private boolean deliveryEnabled;

    public BookingAttendee(String email) {
        this.email = email;
    }
}
