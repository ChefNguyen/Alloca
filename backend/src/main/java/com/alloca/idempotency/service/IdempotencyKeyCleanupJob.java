package com.alloca.idempotency.service;

import com.alloca.idempotency.repository.IdempotencyKeyRepository;
import java.time.Clock;
import java.time.Instant;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Periodically purges expired {@code idempotency_keys} rows in bounded batches.
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "alloca.idempotency.cleanup.enabled", havingValue = "true", matchIfMissing = true)
public class IdempotencyKeyCleanupJob {

    static final int BATCH_SIZE = 500;

    private final IdempotencyKeyRepository repository;
    private final TransactionTemplate transactionTemplate;
    private final Clock clock;

    public IdempotencyKeyCleanupJob(
            IdempotencyKeyRepository repository,
            PlatformTransactionManager transactionManager,
            Clock clock
    ) {
        this.repository = repository;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${alloca.idempotency.cleanup.interval-ms:3600000}")
    public void runScheduled() {
        purgeExpired();
    }

    public int purgeExpired() {
        Instant now = clock.instant();
        int totalDeleted = 0;
        while (true) {
            Integer deleted = transactionTemplate.execute(status -> repository.deleteExpiredBatch(now, BATCH_SIZE));
            int batchCount = deleted == null ? 0 : deleted;
            totalDeleted += batchCount;
            if (batchCount < BATCH_SIZE) {
                break;
            }
        }
        if (totalDeleted > 0) {
            log.info("Purged {} expired idempotency key(s)", totalDeleted);
        }
        return totalDeleted;
    }
}

