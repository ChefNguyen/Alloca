package com.alloca.idempotency.repository;

import com.alloca.idempotency.domain.IdempotencyKeyRecord;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface IdempotencyKeyRepository extends JpaRepository<IdempotencyKeyRecord, UUID> {

    Optional<IdempotencyKeyRecord> findByActorIdAndOperationAndIdempotencyKey(
            UUID actorId,
            String operation,
            String idempotencyKey
    );

    @Modifying
    @Query(value = """
            delete from idempotency_keys
            where actor_id = :actorId
              and operation = :operation
              and idempotency_key = :idempotencyKey
              and expires_at <= :now
            """, nativeQuery = true)
    int deleteExpiredKey(
            @Param("actorId") UUID actorId,
            @Param("operation") String operation,
            @Param("idempotencyKey") String idempotencyKey,
            @Param("now") Instant now
    );

    @Modifying
    @Query(value = """
            insert into idempotency_keys
                (id, actor_id, operation, idempotency_key, request_hash, created_at, expires_at)
            values
                (:id, :actorId, :operation, :idempotencyKey, :requestHash, :createdAt, :expiresAt)
            on conflict (actor_id, operation, idempotency_key) do nothing
            """, nativeQuery = true)
    int insertPlaceholder(
            @Param("id") UUID id,
            @Param("actorId") UUID actorId,
            @Param("operation") String operation,
            @Param("idempotencyKey") String idempotencyKey,
            @Param("requestHash") String requestHash,
            @Param("createdAt") Instant createdAt,
            @Param("expiresAt") Instant expiresAt
    );

    @Modifying
    @Query(value = """
            update idempotency_keys
            set response_status = :responseStatus,
                response_location = :responseLocation,
                response_body = :responseBody,
                completed_at = :completedAt
            where id = :id
            """, nativeQuery = true)
    int complete(
            @Param("id") UUID id,
            @Param("responseStatus") int responseStatus,
            @Param("responseLocation") String responseLocation,
            @Param("responseBody") String responseBody,
            @Param("completedAt") Instant completedAt
    );

    @Modifying
    @Query(value = """
            delete from idempotency_keys
            where ctid in (
                select ctid from idempotency_keys
                where expires_at <= :now
                limit :batchSize
            )
            """, nativeQuery = true)
    int deleteExpiredBatch(@Param("now") Instant now, @Param("batchSize") int batchSize);
}

