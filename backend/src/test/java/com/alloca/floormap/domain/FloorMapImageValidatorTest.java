package com.alloca.floormap.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.alloca.common.exception.ApiException;
import com.alloca.common.exception.ErrorCode;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class FloorMapImageValidatorTest {

    static byte[] createTestImage(String format, int width, int height) throws IOException {
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, format, out);
        return out.toByteArray();
    }

    @Test
    void acceptsValidPngAndExtractsDimensions() throws Exception {
        byte[] png = createTestImage("png", 1200, 800);
        ValidatedFloorMapImage validated = FloorMapImageValidator.validate(png);

        assertThat(validated.contentType()).isEqualTo("image/png");
        assertThat(validated.extension()).isEqualTo("png");
        assertThat(validated.width()).isEqualTo(1200);
        assertThat(validated.height()).isEqualTo(800);
    }

    @Test
    void acceptsValidJpegAndExtractsDimensions() throws Exception {
        byte[] jpg = createTestImage("jpg", 640, 480);
        ValidatedFloorMapImage validated = FloorMapImageValidator.validate(jpg);

        assertThat(validated.contentType()).isEqualTo("image/jpeg");
        assertThat(validated.extension()).isEqualTo("jpg");
        assertThat(validated.width()).isEqualTo(640);
        assertThat(validated.height()).isEqualTo(480);
    }

    @Test
    void rejectsSvgDisguisedAsImageWith400() {
        byte[] svg = "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>"
                .getBytes(StandardCharsets.UTF_8);

        assertThatThrownBy(() -> FloorMapImageValidator.validate(svg))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(api.getCode()).isEqualTo(ErrorCode.VALIDATION_ERROR);
                });
    }

    @Test
    void rejectsExecutableBytesWith400() {
        byte[] exe = new byte[] {'M', 'Z', 0x00, 0x01, 0x02, 0x03, 0x04, 0x05};

        assertThatThrownBy(() -> FloorMapImageValidator.validate(exe))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                });
    }

    @Test
    void rejectsSpoofedPngHeaderWithCorruptBody() {
        byte[] fakePng = new byte[] {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x01, 0x02};

        assertThatThrownBy(() -> FloorMapImageValidator.validate(fakePng))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                });
    }

    @Test
    void rejectsOversizedPayloadOver10MiBWith413() {
        byte[] oversized = new byte[FloorMapImageValidator.MAX_FILE_BYTES + 1];

        assertThatThrownBy(() -> FloorMapImageValidator.validate(oversized))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE);
                });
    }
}
