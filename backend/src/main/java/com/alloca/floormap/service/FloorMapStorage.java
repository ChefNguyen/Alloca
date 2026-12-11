package com.alloca.floormap.service;

import java.util.Optional;
import java.util.UUID;

/**
 * Storage abstraction for floor map images: Amazon S3 via IAM instance role under the {@code aws}
 * profile ({@link AwsFloorMapStorage}), or Cloudflare R2 / local directory fallback under non-AWS
 * profiles ({@link HybridFloorMapStorage}).
 */
public interface FloorMapStorage {

    record StoredImage(byte[] bytes, String contentType) {
    }

    String store(UUID zoneId, String extension, String contentType, byte[] bytes);

    void delete(String storedUrl);

    Optional<StoredImage> loadLocal(UUID zoneId, String filename);
}
