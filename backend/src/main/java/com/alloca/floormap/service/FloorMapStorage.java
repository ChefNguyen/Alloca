package com.alloca.floormap.service;

import java.util.Optional;
import java.util.UUID;

/**
 * Storage abstraction for floor map images (Cloudflare R2 S3-compatible storage in deployment,
 * with local directory fallback when R2 credentials are unconfigured in local development).
 */
public interface FloorMapStorage {

    record StoredImage(byte[] bytes, String contentType) {
    }

    String store(UUID zoneId, String extension, String contentType, byte[] bytes);

    void delete(String storedUrl);

    Optional<StoredImage> loadLocal(UUID zoneId, String filename);
}
