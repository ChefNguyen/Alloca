package com.alloca.booking.repository;

import com.alloca.booking.domain.Booking;
import com.alloca.booking.domain.BookingStatus;
import java.util.Map;
import org.springframework.data.jpa.domain.Specification;

public interface BookingStatusCounts {
    Map<BookingStatus, Long> countByStatus(Specification<Booking> scope);
}
