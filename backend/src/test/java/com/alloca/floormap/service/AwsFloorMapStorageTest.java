package com.alloca.floormap.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.alloca.common.exception.ApiException;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;

class AwsFloorMapStorageTest {
    private final S3Client client = mock(S3Client.class);
    private final AwsFloorMapStorage storage = new AwsFloorMapStorage("alloca-maps", "https://alloca.example/", client);

    @Test
    void storesAndDeletesTheSameMapKey() {
        UUID zone = UUID.randomUUID();
        String url = storage.store(zone, "png", "image/png", new byte[] {1, 2, 3});

        var request = ArgumentCaptor.forClass(PutObjectRequest.class);
        verify(client).putObject(request.capture(), any(RequestBody.class));
        assertThat(request.getValue().bucket()).isEqualTo("alloca-maps");
        assertThat(request.getValue().contentType()).isEqualTo("image/png");
        assertThat(request.getValue().key()).startsWith("maps/zones/" + zone + "/").endsWith(".png");
        assertThat(url).isEqualTo("https://alloca.example/" + request.getValue().key());

        storage.delete(url);
        verify(client).deleteObject(DeleteObjectRequest.builder()
                .bucket("alloca-maps").key(request.getValue().key()).build());
    }

    @Test
    void ignoresLegacyUrlsAndKeysOutsideMapStorage() {
        storage.delete("https://old.example/zones/old.png");
        storage.delete("https://alloca.example/index.html");
        storage.delete("https://alloca.example/maps/zones/../../index.html");
        verifyNoInteractions(client);
    }

    @Test
    void rejectsInsecureOrInvalidViewerOrigin() {
        assertThatThrownBy(() -> new AwsFloorMapStorage("alloca-maps", "http://alloca.example", client))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new AwsFloorMapStorage("", "https://alloca.example", client))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void reportsS3FailureAsBadGateway() {
        when(client.putObject(any(PutObjectRequest.class), any(RequestBody.class)))
                .thenThrow(S3Exception.builder().statusCode(403).build());

        assertThatThrownBy(() -> storage.store(UUID.randomUUID(), "jpg", "image/jpeg", new byte[] {1}))
                .isInstanceOfSatisfying(ApiException.class,
                        error -> assertThat(error.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY));
    }
}
