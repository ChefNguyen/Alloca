package com.alloca.floormap.service;

import com.alloca.common.exception.ApiException;
import com.alloca.common.exception.ErrorCode;
import jakarta.annotation.PreDestroy;
import java.net.URI;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;

@Service
@Profile("aws")
public class AwsFloorMapStorage implements FloorMapStorage {
    private static final Logger log = LoggerFactory.getLogger(AwsFloorMapStorage.class);
    private static final Pattern MAP_KEY = Pattern.compile("maps/zones/[a-f0-9-]{36}/[a-f0-9-]{36}\\.(png|jpg)");

    private final String bucket;
    private final String viewerOrigin;
    private final S3Client client;

    @Autowired
    public AwsFloorMapStorage(@Value("${FLOOR_MAP_S3_BUCKET}") String bucket,
                              @Value("${ALLOCA_VIEWER_ORIGIN}") String viewerOrigin,
                              @Value("${AWS_REGION}") String region) {
        this(bucket, viewerOrigin, S3Client.builder()
                .region(Region.of(region))
                .overrideConfiguration(config -> config.apiCallTimeout(Duration.ofSeconds(30)))
                .build());
    }

    AwsFloorMapStorage(String bucket, String viewerOrigin, S3Client client) {
        URI origin = URI.create(viewerOrigin);
        if (bucket.isBlank() || !"https".equals(origin.getScheme()) || origin.getHost() == null
                || origin.getUserInfo() != null || origin.getQuery() != null || origin.getFragment() != null
                || (!origin.getPath().isEmpty() && !"/".equals(origin.getPath()))) {
            throw new IllegalArgumentException("AWS floor maps require an S3 bucket and an HTTPS viewer origin");
        }
        this.bucket = bucket;
        this.viewerOrigin = "https://" + origin.getRawAuthority();
        this.client = client;
    }

    @Override
    public String store(UUID zoneId, String extension, String contentType, byte[] bytes) {
        String key = "maps/zones/" + zoneId + "/" + UUID.randomUUID() + "." + extension;
        try {
            client.putObject(PutObjectRequest.builder().bucket(bucket).key(key).contentType(contentType).build(),
                    RequestBody.fromBytes(bytes));
            return viewerOrigin + "/" + key;
        } catch (SdkException ex) {
            log.error("S3 floor map upload failed for key {} ({})", key, ex.getClass().getSimpleName());
            throw new ApiException(HttpStatus.BAD_GATEWAY, ErrorCode.INTERNAL_SERVER_ERROR,
                    "Failed to upload floor map to object storage");
        }
    }

    @Override
    public void delete(String storedUrl) {
        String prefix = viewerOrigin + "/";
        if (storedUrl == null || !storedUrl.startsWith(prefix)) return;
        String key = storedUrl.substring(prefix.length());
        if (!MAP_KEY.matcher(key).matches()) return;
        try {
            client.deleteObject(DeleteObjectRequest.builder().bucket(bucket).key(key).build());
        } catch (SdkException ex) {
            log.warn("S3 floor map deletion failed for key {} ({})", key, ex.getClass().getSimpleName());
        }
    }

    @Override
    public Optional<StoredImage> loadLocal(UUID zoneId, String filename) {
        return Optional.empty();
    }

    @PreDestroy
    void close() {
        client.close();
    }
}
