package com.alloca.booking.repository;

import com.alloca.booking.domain.Booking;
import com.alloca.booking.domain.BookingStatus;
import jakarta.persistence.EntityManager;
import java.util.EnumMap;
import java.util.Map;
import org.springframework.data.jpa.domain.Specification;

class BookingStatusCountsImpl implements BookingStatusCounts {
    private final EntityManager entityManager;

    BookingStatusCountsImpl(EntityManager entityManager) {
        this.entityManager = entityManager;
    }

    @Override
    public Map<BookingStatus, Long> countByStatus(Specification<Booking> scope) {
        var cb = entityManager.getCriteriaBuilder();
        var query = cb.createTupleQuery();
        var booking = query.from(Booking.class);
        var status = booking.<BookingStatus>get("status");
        query.multiselect(status, cb.count(booking))
                .where(scope.toPredicate(booking, query, cb))
                .groupBy(status);

        var counts = new EnumMap<BookingStatus, Long>(BookingStatus.class);
        for (var value : BookingStatus.values()) counts.put(value, 0L);
        for (var row : entityManager.createQuery(query).getResultList()) {
            counts.put(row.get(0, BookingStatus.class), row.get(1, Long.class));
        }
        return counts;
    }
}
