package com.alloca.idempotency.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.alloca.common.exception.ApiException;
import com.alloca.common.exception.ErrorCode;
import com.alloca.idempotency.domain.IdempotencyKeyRecord;
import com.alloca.idempotency.dto.IdempotentResult;
import com.alloca.idempotency.repository.IdempotencyKeyRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

@ExtendWith(MockitoExtension.class)
class IdempotencyServiceTest {

    private static final Instant FIXED_NOW = Instant.parse("2030-06-10T01:00:00Z");
    private static final String HASH_A = "a".repeat(64);
    private static final String HASH_B = "b".repeat(64);

    @Mock
    private IdempotencyKeyRepository repository;

    private RecordingTransactionManager txManager;
    private ObjectMapper objectMapper;
    private IdempotencyService service;

    private final UUID actorId = UUID.randomUUID();

    record SamplePayload(UUID id, Instant createdAt) {
    }

    @BeforeEach
    void setUp() {
        txManager = new RecordingTransactionManager();
        objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());
        Clock clock = Clock.fixed(FIXED_NOW, ZoneOffset.UTC);
        service = new IdempotencyService(repository, txManager, objectMapper, clock);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "has space", "bad/slash", "bad?query", "non-ascii-é"})
    @DisplayName("Rejects invalid Idempotency-Key formats with 400 VALIDATION_ERROR before opening a transaction")
    void rejectsInvalidKeyFormats(String invalidKey) {
        assertThatThrownBy(() -> service.execute(
                actorId, IdempotencyHasher.OP_CREATE_BOOKING, invalidKey, HASH_A, Void.class,
                () -> new IdempotencyService.ActionOutcome<>(204, null, null)))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(ex.getCode()).isEqualTo(ErrorCode.VALIDATION_ERROR);
                    assertThat(ex.getFieldErrors()).singleElement()
                            .extracting(fe -> fe.field()).isEqualTo(IdempotencyService.HEADER_NAME);
                });

        verifyNoInteractions(repository);
        assertThat(txManager.begunCount).isZero();
    }

    @Test
    @DisplayName("Rejects Idempotency-Key exceeding 128 characters")
    void rejectsOverlongKey() {
        String tooLong = "k".repeat(129);
        assertThatThrownBy(() -> IdempotencyService.validateKey(tooLong))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(ex.getCode()).isEqualTo(ErrorCode.VALIDATION_ERROR);
                });
    }

    @Test
    @DisplayName("Executes action, stores response snapshot, and commits in a single READ_COMMITTED transaction")
    void freshKeyExecutesAndStoresSnapshot() throws Exception {
        String key = "req-123_abc:v1.0";
        UUID bookingId = UUID.randomUUID();
        SamplePayload payload = new SamplePayload(bookingId, FIXED_NOW);
        String location = "/api/v1/bookings/" + bookingId;

        when(repository.insertPlaceholder(any(), eq(actorId), eq(IdempotencyHasher.OP_CREATE_BOOKING),
                eq(key), eq(HASH_A), eq(FIXED_NOW), eq(FIXED_NOW.plus(Duration.ofHours(24)))))
                .thenReturn(1);

        IdempotentResult<SamplePayload> result = service.execute(
                actorId,
                IdempotencyHasher.OP_CREATE_BOOKING,
                key,
                HASH_A,
                SamplePayload.class,
                () -> new IdempotencyService.ActionOutcome<>(201, location, payload)
        );

        assertThat(result.replayed()).isFalse();
        assertThat(result.status()).isEqualTo(201);
        assertThat(result.location()).isEqualTo(location);
        assertThat(result.body()).isEqualTo(payload);
        assertThat(txManager.lastIsolationLevel).isEqualTo(TransactionDefinition.ISOLATION_READ_COMMITTED);
        assertThat(txManager.committedCount).isEqualTo(1);
        assertThat(txManager.rolledBackCount).isZero();

        ArgumentCaptor<String> bodyCaptor = ArgumentCaptor.forClass(String.class);
        var order = inOrder(repository);
        order.verify(repository).deleteExpiredKey(actorId, IdempotencyHasher.OP_CREATE_BOOKING, key, FIXED_NOW);
        order.verify(repository).insertPlaceholder(any(), eq(actorId), eq(IdempotencyHasher.OP_CREATE_BOOKING),
                eq(key), eq(HASH_A), eq(FIXED_NOW), eq(FIXED_NOW.plus(Duration.ofHours(24))));
        order.verify(repository).complete(any(), eq(201), eq(location), bodyCaptor.capture(), eq(FIXED_NOW));
        assertThat(objectMapper.readValue(bodyCaptor.getValue(), SamplePayload.class)).isEqualTo(payload);
    }

    @Test
    @DisplayName("Replays saved snapshot without running action when key already exists with matching hash")
    void existingKeyWithMatchingHashReplaysSnapshot() throws Exception {
        String key = UUID.randomUUID().toString();
        UUID bookingId = UUID.randomUUID();
        SamplePayload payload = new SamplePayload(bookingId, FIXED_NOW);
        String location = "/api/v1/bookings/" + bookingId;
        String json = objectMapper.writeValueAsString(payload);

        IdempotencyKeyRecord saved = new IdempotencyKeyRecord(
                UUID.randomUUID(), actorId, IdempotencyHasher.OP_CREATE_BOOKING, key, HASH_A,
                201, location, json, FIXED_NOW.minusSeconds(60), FIXED_NOW.minusSeconds(59),
                FIXED_NOW.plus(Duration.ofHours(23)));

        when(repository.insertPlaceholder(any(), any(), any(), any(), any(), any(), any())).thenReturn(0);
        when(repository.findByActorIdAndOperationAndIdempotencyKey(
                actorId, IdempotencyHasher.OP_CREATE_BOOKING, key)).thenReturn(Optional.of(saved));

        AtomicBoolean actionCalled = new AtomicBoolean(false);
        IdempotentResult<SamplePayload> result = service.execute(
                actorId,
                IdempotencyHasher.OP_CREATE_BOOKING,
                key,
                HASH_A,
                SamplePayload.class,
                () -> {
                    actionCalled.set(true);
                    return new IdempotencyService.ActionOutcome<>(201, location, payload);
                }
        );

        assertThat(actionCalled).isFalse();
        assertThat(result.replayed()).isTrue();
        assertThat(result.status()).isEqualTo(201);
        assertThat(result.location()).isEqualTo(location);
        assertThat(result.body()).isEqualTo(payload);
        verify(repository, never()).complete(any(), anyInt(), any(), any(), any());
    }

    @Test
    @DisplayName("Replays 204 No Content with null body cleanly for void operations")
    void replaysVoidOperation() {
        String key = UUID.randomUUID().toString();
        IdempotencyKeyRecord saved = new IdempotencyKeyRecord(
                UUID.randomUUID(), actorId, IdempotencyHasher.OP_CANCEL_BOOKING, key, HASH_A,
                204, null, null, FIXED_NOW.minusSeconds(10), FIXED_NOW.minusSeconds(9),
                FIXED_NOW.plus(Duration.ofHours(23)));

        when(repository.insertPlaceholder(any(), any(), any(), any(), any(), any(), any())).thenReturn(0);
        when(repository.findByActorIdAndOperationAndIdempotencyKey(
                actorId, IdempotencyHasher.OP_CANCEL_BOOKING, key)).thenReturn(Optional.of(saved));

        IdempotentResult<Void> result = service.execute(
                actorId, IdempotencyHasher.OP_CANCEL_BOOKING, key, HASH_A, Void.class,
                () -> new IdempotencyService.ActionOutcome<>(204, null, null));

        assertThat(result.replayed()).isTrue();
        assertThat(result.status()).isEqualTo(204);
        assertThat(result.location()).isNull();
        assertThat(result.body()).isNull();
    }

    @Test
    @DisplayName("Throws 422 IDEMPOTENCY_KEY_REUSED when key exists with a different request hash")
    void existingKeyWithDifferentHashThrows422() {
        String key = UUID.randomUUID().toString();
        IdempotencyKeyRecord saved = new IdempotencyKeyRecord(
                UUID.randomUUID(), actorId, IdempotencyHasher.OP_CREATE_BOOKING, key, HASH_A,
                201, "/api/v1/bookings/1", "{}", FIXED_NOW.minusSeconds(60), FIXED_NOW.minusSeconds(59),
                FIXED_NOW.plus(Duration.ofHours(23)));

        when(repository.insertPlaceholder(any(), any(), any(), any(), any(), any(), any())).thenReturn(0);
        when(repository.findByActorIdAndOperationAndIdempotencyKey(
                actorId, IdempotencyHasher.OP_CREATE_BOOKING, key)).thenReturn(Optional.of(saved));

        AtomicBoolean actionCalled = new AtomicBoolean(false);
        assertThatThrownBy(() -> service.execute(
                actorId, IdempotencyHasher.OP_CREATE_BOOKING, key, HASH_B, SamplePayload.class,
                () -> {
                    actionCalled.set(true);
                    return new IdempotencyService.ActionOutcome<>(201, null, null);
                }))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
                    assertThat(ex.getCode()).isEqualTo(ErrorCode.IDEMPOTENCY_KEY_REUSED);
                });

        assertThat(actionCalled).isFalse();
        assertThat(txManager.rolledBackCount).isEqualTo(1);
        verify(repository, never()).complete(any(), anyInt(), any(), any(), any());
    }

    @Test
    @DisplayName("Rolls back the single transaction and skips complete() when the business action throws")
    void actionFailureRollsBackTransaction() {
        String key = UUID.randomUUID().toString();
        when(repository.insertPlaceholder(any(), any(), any(), any(), any(), any(), any())).thenReturn(1);

        assertThatThrownBy(() -> service.execute(
                actorId, IdempotencyHasher.OP_CREATE_BOOKING, key, HASH_A, SamplePayload.class,
                () -> {
                    throw ApiException.conflict(ErrorCode.BOOKING_TIME_CONFLICT, "Slot taken");
                }))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(ex.getCode()).isEqualTo(ErrorCode.BOOKING_TIME_CONFLICT);
                });

        assertThat(txManager.rolledBackCount).isEqualTo(1);
        assertThat(txManager.committedCount).isZero();
        verify(repository, never()).complete(any(), anyInt(), any(), any(), any());
    }

    private static final class RecordingTransactionManager implements PlatformTransactionManager {
        int begunCount;
        int committedCount;
        int rolledBackCount;
        int lastIsolationLevel;

        @Override
        public TransactionStatus getTransaction(TransactionDefinition definition) {
            begunCount++;
            lastIsolationLevel = definition.getIsolationLevel();
            return new SimpleTransactionStatus();
        }

        @Override
        public void commit(TransactionStatus status) {
            committedCount++;
        }

        @Override
        public void rollback(TransactionStatus status) {
            rolledBackCount++;
        }
    }
}

