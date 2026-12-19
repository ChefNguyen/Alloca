package com.alloca.idempotency.service;

import com.alloca.common.exception.ApiException;
import com.alloca.common.exception.ErrorCode;
import com.alloca.idempotency.domain.IdempotencyKeyRecord;
import com.alloca.idempotency.dto.IdempotentResult;
import com.alloca.idempotency.repository.IdempotencyKeyRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.f4b6a3.uuid.UuidCreator;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Executes write operations idempotently using a single PostgreSQL {@code READ COMMITTED}
 * transaction.
 *
 * <p>Within the transaction:
 * <ol>
 *   <li>Any expired row for {@code (actorId, operation, idempotencyKey)} is deleted lazily.</li>
 *   <li>A placeholder row is inserted via {@code INSERT ... ON CONFLICT DO NOTHING}. Concurrent
 *       duplicate requests block on the unique index until the first transaction finishes.</li>
 *   <li>If inserted, the business action runs inside the same transaction and the response
 *       snapshot is written before commit. Any exception rolls back both the business mutation and
 *       the idempotency row.</li>
 *   <li>If not inserted, the committed snapshot is read, its canonical {@code request_hash} is
 *       verified ({@code 422 IDEMPOTENCY_KEY_REUSED} on mismatch), and the saved response is
 *       replayed byte-for-byte.</li>
 * </ol>
 */
@Service
public class IdempotencyService {

    public static final String HEADER_NAME = "Idempotency-Key";
    public static final String REPLAYED_HEADER_NAME = "Idempotency-Replayed";
    public static final Duration DEFAULT_TTL = Duration.ofHours(24);
    private static final Pattern KEY_PATTERN = Pattern.compile("^[A-Za-z0-9._:-]{1,128}$");

    private final IdempotencyKeyRepository repository;
    private final TransactionTemplate readCommittedTx;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    @Autowired
    public IdempotencyService(
            IdempotencyKeyRepository repository,
            PlatformTransactionManager transactionManager,
            ObjectMapper objectMapper,
            Clock clock
    ) {
        this(repository, createReadCommittedTemplate(transactionManager), objectMapper, clock);
    }

    IdempotencyService(
            IdempotencyKeyRepository repository,
            TransactionTemplate readCommittedTx,
            ObjectMapper objectMapper,
            Clock clock
    ) {
        this.repository = repository;
        this.readCommittedTx = readCommittedTx;
        this.objectMapper = objectMapper;
        this.clock = clock;
    }

    public record ActionOutcome<T>(int status, String location, T body) {
    }

    public <T> IdempotentResult<T> execute(
            UUID actorId,
            String operation,
            String idempotencyKey,
            String requestHash,
            Class<T> responseType,
            Supplier<ActionOutcome<T>> action
    ) {
        if (actorId == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.ACCESS_DENIED, "Authentication required");
        }
        validateKey(idempotencyKey);

        return readCommittedTx.execute(status -> {
            Instant now = clock.instant();
            repository.deleteExpiredKey(actorId, operation, idempotencyKey, now);

            UUID recordId = UuidCreator.getTimeOrderedEpoch();
            int inserted = repository.insertPlaceholder(
                    recordId,
                    actorId,
                    operation,
                    idempotencyKey,
                    requestHash,
                    now,
                    now.plus(DEFAULT_TTL)
            );

            if (inserted == 0) {
                return replayExisting(actorId, operation, idempotencyKey, requestHash, responseType);
            }

            ActionOutcome<T> outcome = action.get();
            String serializedBody = serializeBody(outcome.body());
            Instant completedAt = clock.instant();
            repository.complete(recordId, outcome.status(), outcome.location(), serializedBody, completedAt);
            return new IdempotentResult<>(outcome.status(), outcome.location(), outcome.body(), false);
        });
    }

    private <T> IdempotentResult<T> replayExisting(
            UUID actorId,
            String operation,
            String idempotencyKey,
            String requestHash,
            Class<T> responseType
    ) {
        IdempotencyKeyRecord existing = repository
                .findByActorIdAndOperationAndIdempotencyKey(actorId, operation, idempotencyKey)
                .orElseThrow(() -> new IllegalStateException(
                        "Idempotency key disappeared after conflict for operation " + operation));

        if (!existing.getRequestHash().equals(requestHash)) {
            throw new ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    ErrorCode.IDEMPOTENCY_KEY_REUSED,
                    "Idempotency-Key was already used with a different request payload"
            );
        }

        if (existing.getResponseStatus() == null) {
            throw new IllegalStateException("Committed idempotency record is missing response_status");
        }

        T body = deserializeBody(existing.getResponseBody(), responseType);
        return new IdempotentResult<>(
                existing.getResponseStatus(),
                existing.getResponseLocation(),
                body,
                true
        );
    }

    public static void validateKey(String idempotencyKey) {
        if (idempotencyKey == null || !KEY_PATTERN.matcher(idempotencyKey).matches()) {
            throw ApiException.invalidField(
                    HEADER_NAME,
                    "Idempotency-Key must be 1 to 128 characters matching [A-Za-z0-9._:-]"
            );
        }
    }

    private String serializeBody(Object body) {
        if (body == null) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(body);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to serialize idempotency response snapshot", ex);
        }
    }

    private <T> T deserializeBody(String rawBody, Class<T> responseType) {
        if (rawBody == null || responseType == Void.class) {
            return null;
        }
        try {
            return objectMapper.readValue(rawBody, responseType);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to deserialize idempotency response snapshot", ex);
        }
    }

    private static TransactionTemplate createReadCommittedTemplate(PlatformTransactionManager transactionManager) {
        TransactionTemplate template = new TransactionTemplate(transactionManager);
        template.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRED);
        return template;
    }
}

