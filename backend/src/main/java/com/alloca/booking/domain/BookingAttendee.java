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

    @Column(name = "delivery_enabled", nullable = false)
    private boolean deliveryEnabled;

    public BookingAttendee(String email, boolean deliveryEnabled) {
        this.email = email;
        this.deliveryEnabled = deliveryEnabled;
    }
}
