package com.alloca.idempotency.dto;

/**
 * Result of an idempotent write execution, including whether it was replayed from a saved snapshot.
 */
public record IdempotentResult<T>(
        int status,
        String location,
        T body,
        boolean replayed
) {
}

