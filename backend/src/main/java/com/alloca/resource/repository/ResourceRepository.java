package com.alloca.resource.repository;

import com.alloca.resource.domain.Resource;
import com.alloca.resource.domain.ResourceStatus;
import com.alloca.resource.dto.CurrentAvailability;
import jakarta.persistence.LockModeType;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ResourceRepository extends JpaRepository<Resource, UUID>, JpaSpecificationExecutor<Resource> {

    @Query("""
            select new com.alloca.resource.dto.CurrentAvailability(r.id,
                case
                    when r.status = com.alloca.resource.domain.ResourceStatus.SUSPENDED then 'SUSPENDED'
                    when exists (select b.id from Booking b where b.resource.id = r.id
                        and b.status = com.alloca.booking.domain.BookingStatus.CONFIRMED
                        and b.startTime <= :now and b.endTime > :now) then 'BOOKED'
                    when exists (select s.id from ResourceSchedule s where s.resourceId = r.id
                        and s.dayOfWeek = :day and s.startTime <= cast(:time as LocalTime)
                        and s.endTime > cast(:time as LocalTime)) then 'AVAILABLE'
                    else 'CLOSED'
                end)
            from Resource r where r.status <> com.alloca.resource.domain.ResourceStatus.DELETED
            """)
    List<CurrentAvailability> currentAvailability(@Param("now") Instant now,
            @Param("day") short day, @Param("time") String time);

    @Override
    @EntityGraph(attributePaths = {"zone", "department"})
    Page<Resource> findAll(Specification<Resource> spec, Pageable pageable);

    @EntityGraph(attributePaths = {"zone", "department"})
    @Query("select r from Resource r where r.id = :id")
    Optional<Resource> findWithRelationsById(@Param("id") UUID id);

    @Query("""
            select r.id from Resource r
            where r.status <> com.alloca.resource.domain.ResourceStatus.DELETED
              and (:departmentId is null or r.department.id = :departmentId)
            """)
    List<UUID> findNonDeletedResourceIds(@Param("departmentId") UUID departmentId);

    /** Đếm số lượng tài nguyên ngăn chặn việc xóa zone; truyền trạng thái DELETED để bỏ qua các tài nguyên đã xóa mềm. */
    long countByZone_IdAndStatusNot(UUID zoneId, ResourceStatus status);

    @EntityGraph(attributePaths = {"zone", "department"})
    List<Resource> findByZone_IdAndStatusNot(UUID zoneId, ResourceStatus status);

    /** Đếm toàn bộ tài nguyên thuộc department, bao gồm cả tài nguyên đã xóa mềm (vì vẫn giữ khóa ngoại tới department). */
    long countByDepartment_Id(UUID departmentId);

    /** Khóa bi quan hàng tài nguyên bằng câu lệnh SELECT ... FOR UPDATE (BR-RESOURCE-02: Transactional lock tránh race condition). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from Resource r where r.id = :id")
    Optional<Resource> findByIdForUpdate(@Param("id") UUID id);

    /** Tìm danh sách ID các booking CONFIRMED đang diễn ra hoặc sắp tới trong tương lai (end_time > now). */
    @Query(value = """
            select b.id from bookings b
            where b.resource_id = :resourceId
              and b.status = 'CONFIRMED'
              and b.end_time > :now
            order by b.start_time
            """, nativeQuery = true)
    List<UUID> findActiveConfirmedBookingIds(@Param("resourceId") UUID resourceId, @Param("now") Instant now);

    /** DTO đại diện cho một booking CONFIRMED đang hoạt động với khoảng thời gian tính theo UTC. */
    record ActiveBooking(UUID id, Instant startTime, Instant endTime) {
    }

    /** Raw rows {@code [id, start_time, end_time]}; use {@link #findActiveConfirmedBookings}. */
    @Query(value = """
            select b.id, b.start_time, b.end_time from bookings b
            where b.resource_id = :resourceId
              and b.status = 'CONFIRMED'
              and b.end_time > :now
            order by b.start_time
            """, nativeQuery = true)
    List<Object[]> findActiveConfirmedBookingRows(@Param("resourceId") UUID resourceId, @Param("now") Instant now);

    default List<ActiveBooking> findActiveConfirmedBookings(UUID resourceId, Instant now) {
        return findActiveConfirmedBookingRows(resourceId, now).stream()
                .map(row -> new ActiveBooking((UUID) row[0], toInstant(row[1]), toInstant(row[2])))
                .toList();
    }

    /** The driver may return any of these for timestamptz, depending on Hibernate/JDBC settings. */
    private static Instant toInstant(Object value) {
        if (value instanceof Instant instant) {
            return instant;
        } else if (value instanceof OffsetDateTime offsetDateTime) {
            return offsetDateTime.toInstant();
        } else if (value instanceof Timestamp timestamp) {
            return timestamp.toInstant();
        } else if (value instanceof java.util.Date date) {
            return date.toInstant();
        }
        throw new IllegalStateException("Unexpected timestamp type " + (value != null ? value.getClass() : "null"));
    }
}
