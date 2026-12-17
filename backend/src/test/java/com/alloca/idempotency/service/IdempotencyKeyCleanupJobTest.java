package com.alloca.idempotency.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.alloca.idempotency.repository.IdempotencyKeyRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

@ExtendWith(MockitoExtension.class)
class IdempotencyKeyCleanupJobTest {

    private static final Instant NOW = Instant.parse("2030-06-11T01:00:00Z");

    @Mock
    private IdempotencyKeyRepository repository;

    private IdempotencyKeyCleanupJob job;

    @BeforeEach
    void setUp() {
        PlatformTransactionManager noopTx = new PlatformTransactionManager() {
            @Override public TransactionStatus getTransaction(TransactionDefinition definition) { return new SimpleTransactionStatus(); }
            @Override public void commit(TransactionStatus status) {}
            @Override public void rollback(TransactionStatus status) {}
        };
        job = new IdempotencyKeyCleanupJob(repository, noopTx, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    @DisplayName("Deletes expired keys in batches of 500 until fewer than 500 remain")
    void purgesExpiredKeysInBoundedBatches() {
        when(repository.deleteExpiredBatch(NOW, 500)).thenReturn(500, 500, 120);

        int total = job.purgeExpired();

        assertThat(total).isEqualTo(1120);
        verify(repository, times(3)).deleteExpiredBatch(NOW, 500);
    }

    @Test
    @DisplayName("Stops after a single batch when no expired keys exist")
    void handlesZeroExpiredKeys() {
        when(repository.deleteExpiredBatch(NOW, 500)).thenReturn(0);

        assertThat(job.purgeExpired()).isZero();
        verify(repository, times(1)).deleteExpiredBatch(NOW, 500);
    }
}

