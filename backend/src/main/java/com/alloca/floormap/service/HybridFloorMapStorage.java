package com.alloca.floormap.service;

import com.alloca.common.exception.ApiException;
import com.alloca.common.exception.ErrorCode;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Stores floor map images in Cloudflare R2 via AWS SigV4 S3-compatible HTTPS requests when R2
 * environment variables are set; falls back to a local filesystem directory during local dev.
 */
@Service
@Profile("!aws")
public class HybridFloorMapStorage implements FloorMapStorage {

    private static final Logger log = LoggerFactory.getLogger(HybridFloorMapStorage.class);
    private static final Pattern SAFE_FILENAME = Pattern.compile("^[a-f0-9-]+\\.(png|jpg)$");
    private static final DateTimeFormatter AMZ_DATE_FORMAT =
            DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter DATE_STAMP_FORMAT =
            DateTimeFormatter.ofPattern("yyyyMMdd").withZone(ZoneOffset.UTC);
    private static final String R2_REGION = "auto";
    private static final String S3_SERVICE = "s3";

    private final String r2Endpoint;
    private final String r2AccessKeyId;
    private final String r2SecretAccessKey;
    private final String r2BucketName;
    private final String r2PublicBaseUrl;
    private final Path localBaseDir;
    private final HttpClient httpClient;
    private final Clock clock;
    private final boolean r2Configured;

    @Autowired
    public HybridFloorMapStorage(
            @Value("${app.floor-map.r2.endpoint:}") String r2Endpoint,
            @Value("${app.floor-map.r2.access-key-id:}") String r2AccessKeyId,
            @Value("${app.floor-map.r2.secret-access-key:}") String r2SecretAccessKey,
            @Value("${app.floor-map.r2.bucket-name:alloca-floor-maps}") String r2BucketName,
            @Value("${app.floor-map.r2.public-base-url:}") String r2PublicBaseUrl,
            @Value("${app.floor-map.local-dir:}") String localDir,
            Clock clock) {
        this(
                r2Endpoint,
                r2AccessKeyId,
                r2SecretAccessKey,
                r2BucketName,
                r2PublicBaseUrl,
                localDir,
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build(),
                clock);
    }

    HybridFloorMapStorage(
            String r2Endpoint,
            String r2AccessKeyId,
            String r2SecretAccessKey,
            String r2BucketName,
            String r2PublicBaseUrl,
            String localDir,
            HttpClient httpClient,
            Clock clock) {
        this.r2Endpoint = trimTrailingSlash(r2Endpoint);
        this.r2AccessKeyId = r2AccessKeyId == null ? "" : r2AccessKeyId.trim();
        this.r2SecretAccessKey = r2SecretAccessKey == null ? "" : r2SecretAccessKey.trim();
        this.r2BucketName = r2BucketName == null ? "" : r2BucketName.trim();
        this.r2PublicBaseUrl = trimTrailingSlash(r2PublicBaseUrl);
        this.localBaseDir = (localDir != null && !localDir.isBlank())
                ? Path.of(localDir.trim()).toAbsolutePath().normalize()
                : Path.of(System.getProperty("java.io.tmpdir"), "alloca-floor-maps").toAbsolutePath().normalize();
        this.httpClient = httpClient;
        this.clock = clock;
        this.r2Configured = !this.r2Endpoint.isBlank()
                && !this.r2AccessKeyId.isBlank()
                && !this.r2SecretAccessKey.isBlank()
                && !this.r2BucketName.isBlank()
                && !this.r2PublicBaseUrl.isBlank();

        if (!this.r2Configured) {
            log.warn("R2 floor-map storage is not configured; using local fallback directory {} (development only)",
                    this.localBaseDir);
        }
    }

    public boolean isR2Configured() {
        return r2Configured;
    }

    @Override
    public String store(UUID zoneId, String extension, String contentType, byte[] bytes) {
        String filename = UUID.randomUUID() + "." + extension;
        if (r2Configured) {
            String objectKey = "zones/" + zoneId + "/" + filename;
            uploadToR2(objectKey, contentType, bytes);
            return r2PublicBaseUrl + "/" + objectKey;
        }
        return storeLocally(zoneId, filename, bytes);
    }

    @Override
    public void delete(String storedUrl) {
        if (storedUrl == null || storedUrl.isBlank()) {
            return;
        }
        if (r2Configured && storedUrl.startsWith(r2PublicBaseUrl + "/")) {
            String objectKey = storedUrl.substring((r2PublicBaseUrl + "/").length());
            deleteFromR2(objectKey);
            return;
        }
        String prefix = "/api/v1/zones/";
        String marker = "/floor-map/image/";
        int markerIdx = storedUrl.indexOf(marker);
        if (storedUrl.startsWith(prefix) && markerIdx > prefix.length()) {
            String zoneSegment = storedUrl.substring(prefix.length(), markerIdx);
            String filename = storedUrl.substring(markerIdx + marker.length());
            if (SAFE_FILENAME.matcher(filename).matches()) {
                try {
                    UUID zoneId = UUID.fromString(zoneSegment);
                    Path path = resolveLocalPath(zoneId, filename);
                    Files.deleteIfExists(path);
                } catch (IllegalArgumentException | IOException ex) {
                    log.debug("Could not remove old local floor map {}", storedUrl, ex);
                }
            }
        }
    }

    @Override
    public Optional<StoredImage> loadLocal(UUID zoneId, String filename) {
        if (filename == null || !SAFE_FILENAME.matcher(filename).matches()) {
            return Optional.empty();
        }
        Path path = resolveLocalPath(zoneId, filename);
        if (!Files.isRegularFile(path)) {
            return Optional.empty();
        }
        try {
            byte[] bytes = Files.readAllBytes(path);
            String contentType = filename.endsWith(".png") ? "image/png" : "image/jpeg";
            return Optional.of(new StoredImage(bytes, contentType));
        } catch (IOException ex) {
            throw new ApiException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    ErrorCode.INTERNAL_SERVER_ERROR,
                    "Failed to read stored floor map image");
        }
    }

    private String storeLocally(UUID zoneId, String filename, byte[] bytes) {
        try {
            Path target = resolveLocalPath(zoneId, filename);
            Files.createDirectories(target.getParent());
            Files.write(target, bytes);
            return "/api/v1/zones/" + zoneId + "/floor-map/image/" + filename;
        } catch (IOException ex) {
            throw new ApiException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    ErrorCode.INTERNAL_SERVER_ERROR,
                    "Failed to store floor map image locally");
        }
    }

    private Path resolveLocalPath(UUID zoneId, String filename) {
        Path path = localBaseDir.resolve(zoneId.toString()).resolve(filename).normalize();
        if (!path.startsWith(localBaseDir)) {
            throw ApiException.invalidField("filename", "Invalid floor map path");
        }
        return path;
    }

    private void uploadToR2(String objectKey, String contentType, byte[] bytes) {
        try {
            HttpRequest request = buildSignedS3Request(
                    "PUT", objectKey, contentType, HttpRequest.BodyPublishers.ofByteArray(bytes), bytes);
            HttpResponse<Void> response = httpClient.send(request, HttpResponse.BodyHandlers.discarding());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.error("R2 PUT returned HTTP {} for key {}", response.statusCode(), objectKey);
                throw new ApiException(
                        HttpStatus.BAD_GATEWAY,
                        ErrorCode.INTERNAL_SERVER_ERROR,
                        "Failed to upload floor map to object storage");
            }
        } catch (ApiException ex) {
            throw ex;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    ErrorCode.INTERNAL_SERVER_ERROR,
                    "Floor map upload interrupted");
        } catch (IOException ex) {
            log.error("R2 upload failed for key {}", objectKey, ex);
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    ErrorCode.INTERNAL_SERVER_ERROR,
                    "Failed to upload floor map to object storage");
        }
    }

    private void deleteFromR2(String objectKey) {
        try {
            HttpRequest request = buildSignedS3Request(
                    "DELETE", objectKey, null, HttpRequest.BodyPublishers.noBody(), new byte[0]);
            HttpResponse<Void> response = httpClient.send(request, HttpResponse.BodyHandlers.discarding());
            if (response.statusCode() >= 400 && response.statusCode() != 404) {
                log.warn("R2 DELETE returned HTTP {} for key {}", response.statusCode(), objectKey);
            }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        } catch (IOException ex) {
            log.warn("R2 DELETE failed for key {}", objectKey, ex);
        }
    }

    HttpRequest buildSignedS3Request(
            String method,
            String objectKey,
            String contentType,
            HttpRequest.BodyPublisher bodyPublisher,
            byte[] payloadBytes) {
        URI endpointUri = URI.create(r2Endpoint);
        String normalizedPathPrefix = trimTrailingSlash(endpointUri.getPath());
        String canonicalUri = normalizedPathPrefix + "/" + r2BucketName + "/" + objectKey;
        URI requestUri = URI.create(r2Endpoint + "/" + r2BucketName + "/" + objectKey);

        Instant now = clock.instant();
        String amzDate = AMZ_DATE_FORMAT.format(now);
        String dateStamp = DATE_STAMP_FORMAT.format(now);
        String host = endpointUri.getPort() > 0
                ? endpointUri.getHost() + ":" + endpointUri.getPort()
                : endpointUri.getHost();
        String payloadHash = sha256Hex(payloadBytes);

        String canonicalHeaders = "host:" + host + "\n"
                + "x-amz-content-sha256:" + payloadHash + "\n"
                + "x-amz-date:" + amzDate + "\n";
        String signedHeaders = "host;x-amz-content-sha256;x-amz-date";

        String canonicalRequest = method + "\n"
                + canonicalUri + "\n"
                + "\n"
                + canonicalHeaders + "\n"
                + signedHeaders + "\n"
                + payloadHash;

        String credentialScope = dateStamp + "/" + R2_REGION + "/" + S3_SERVICE + "/aws4_request";
        String stringToSign = "AWS4-HMAC-SHA256\n"
                + amzDate + "\n"
                + credentialScope + "\n"
                + sha256Hex(canonicalRequest.getBytes(StandardCharsets.UTF_8));

        byte[] signingKey = deriveSigningKey(r2SecretAccessKey, dateStamp, R2_REGION, S3_SERVICE);
        String signature = HexFormat.of().formatHex(hmacSha256(signingKey, stringToSign));
        String authorization = "AWS4-HMAC-SHA256 Credential=" + r2AccessKeyId + "/" + credentialScope
                + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature;

        HttpRequest.Builder builder = HttpRequest.newBuilder(requestUri)
                .timeout(Duration.ofSeconds(30))
                .method(method, bodyPublisher)
                .header("x-amz-content-sha256", payloadHash)
                .header("x-amz-date", amzDate)
                .header("Authorization", authorization);
        if (contentType != null && !contentType.isBlank()) {
            builder.header("Content-Type", contentType);
        }
        return builder.build();
    }

    private static byte[] deriveSigningKey(String secretKey, String dateStamp, String region, String service) {
        byte[] kSecret = ("AWS4" + secretKey).getBytes(StandardCharsets.UTF_8);
        byte[] kDate = hmacSha256(kSecret, dateStamp);
        byte[] kRegion = hmacSha256(kDate, region);
        byte[] kService = hmacSha256(kRegion, service);
        return hmacSha256(kService, "aws4_request");
    }

    private static byte[] hmacSha256(byte[] key, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException | InvalidKeyException ex) {
            throw new IllegalStateException("HMAC-SHA256 unavailable", ex);
        }
    }

    private static String sha256Hex(byte[] data) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(data));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    private static String trimTrailingSlash(String value) {
        if (value == null) {
            return "";
        }
        String trimmed = value.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        return trimmed;
    }
}
