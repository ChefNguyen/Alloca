package com.alloca.floormap.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.alloca.floormap.service.FloorMapStorage.StoredImage;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;

class HybridFloorMapStorageTest {

    @TempDir
    Path tempDir;

    @Test
    void storesAndLoadsLocallyWhenR2NotConfigured() {
        Clock clock = Clock.fixed(Instant.parse("2026-12-02T07:00:00Z"), ZoneOffset.UTC);
        HybridFloorMapStorage storage = new HybridFloorMapStorage(
                "", "", "", "alloca-floor-maps", "", tempDir.toString(), clock);

        assertThat(storage.isR2Configured()).isFalse();

        UUID zoneId = UUID.randomUUID();
        byte[] content = new byte[] {1, 2, 3};
        String url = storage.store(zoneId, "png", "image/png", content);

        assertThat(url).startsWith("/api/v1/zones/" + zoneId + "/floor-map/image/");
        String filename = url.substring(url.lastIndexOf('/') + 1);

        Optional<StoredImage> loaded = storage.loadLocal(zoneId, filename);
        assertThat(loaded).isPresent();
        assertThat(loaded.get().contentType()).isEqualTo("image/png");
        assertThat(loaded.get().bytes()).isEqualTo(content);

        // Path traversal is blocked
        assertThat(storage.loadLocal(zoneId, "../secret.png")).isEmpty();

        storage.delete(url);
        assertThat(storage.loadLocal(zoneId, filename)).isEmpty();
    }

    @Test
    @SuppressWarnings("unchecked")
    void uploadsToR2WithAwsSigV4WhenConfigured() throws Exception {
        Clock clock = Clock.fixed(Instant.parse("2026-12-02T07:00:00Z"), ZoneOffset.UTC);
        HttpClient mockClient = mock(HttpClient.class);
        HttpResponse<Object> okResponse = mock(HttpResponse.class);
        when(okResponse.statusCode()).thenReturn(200);
        when(mockClient.send(any(HttpRequest.class), any())).thenReturn(okResponse);

        HybridFloorMapStorage storage = new HybridFloorMapStorage(
                "https://account.r2.cloudflarestorage.com",
                "test-access-key",
                "test-secret-key",
                "alloca-floor-maps",
                "https://cdn.alloca.test",
                tempDir.toString(),
                mockClient,
                clock);

        assertThat(storage.isR2Configured()).isTrue();
        UUID zoneId = UUID.randomUUID();
        String url = storage.store(zoneId, "png", "image/png", new byte[] {10, 20, 30});

        assertThat(url).startsWith("https://cdn.alloca.test/zones/" + zoneId + "/");
        assertThat(url).endsWith(".png");

        ArgumentCaptor<HttpRequest> reqCaptor = ArgumentCaptor.forClass(HttpRequest.class);
        verify(mockClient).send(reqCaptor.capture(), any());
        HttpRequest sent = reqCaptor.getValue();
        assertThat(sent.method()).isEqualTo("PUT");
        assertThat(sent.uri().toString()).startsWith("https://account.r2.cloudflarestorage.com/alloca-floor-maps/zones/" + zoneId);
        assertThat(sent.headers().firstValue("Authorization"))
                .isPresent()
                .get()
                .asString()
                .startsWith("AWS4-HMAC-SHA256 Credential=test-access-key/20261202/auto/s3/aws4_request");
        assertThat(sent.headers().firstValue("x-amz-date")).contains("20261202T070000Z");
    }
}
