package com.alloca.idempotency.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * Persisted idempotency record scoped to {@code (actor_id, operation, idempotency_key)}.
 * Under PostgreSQL READ COMMITTED single-transaction execution, only committed rows holding the
 * completed response snapshot are ever visible to other transactions.
 */
@Entity
@Table(name = "idempotency_keys")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class IdempotencyKeyRecord {

    @Id
    private UUID id;

    @Column(name = "actor_id", nullable = false, updatable = false)
    private UUID actorId;

    @Column(name = "operation", nullable = false, updatable = false, length = 64)
    private String operation;

    @Column(name = "idempotency_key", nullable = false, updatable = false, length = 128)
    private String idempotencyKey;

    @Column(name = "request_hash", nullable = false, updatable = false, length = 64)
    private String requestHash;

    @Column(name = "response_status")
    private Integer responseStatus;

    @Column(name = "response_location", length = 255)
    private String responseLocation;

    @Column(name = "response_body", columnDefinition = "text")
    private String responseBody;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "expires_at", nullable = false, updatable = false)
    private Instant expiresAt;

    public IdempotencyKeyRecord(
            UUID id,
            UUID actorId,
            String operation,
            String idempotencyKey,
            String requestHash,
            Integer responseStatus,
            String responseLocation,
            String responseBody,
            Instant createdAt,
            Instant completedAt,
            Instant expiresAt
    ) {
        this.id = id;
        this.actorId = actorId;
        this.operation = operation;
        this.idempotencyKey = idempotencyKey;
        this.requestHash = requestHash;
        this.responseStatus = responseStatus;
        this.responseLocation = responseLocation;
        this.responseBody = responseBody;
        this.createdAt = createdAt;
        this.completedAt = completedAt;
        this.expiresAt = expiresAt;
    }
}

