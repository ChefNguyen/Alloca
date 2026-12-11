package com.alloca.floormap.domain;

import com.alloca.common.exception.ApiException;
import com.alloca.common.exception.ErrorCode;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Iterator;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import org.springframework.http.HttpStatus;

/**
 * Validates uploaded floor map binaries against the 10 MiB limit and true PNG/JPEG content.
 *
 * <p>Relies on magic bytes and ImageIO reader format names rather than client file extensions or
 * MIME headers so disguised SVG/HTML/executable payloads are always rejected.
 */
public final class FloorMapImageValidator {

    public static final int MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MiB

    private FloorMapImageValidator() {
    }

    public static ValidatedFloorMapImage validate(byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            throw ApiException.invalidField("file", "Floor map image must not be empty");
        }
        if (bytes.length > MAX_FILE_BYTES) {
            throw new ApiException(
                    HttpStatus.PAYLOAD_TOO_LARGE,
                    ErrorCode.VALIDATION_ERROR,
                    "Floor map image must not exceed 10 MiB");
        }

        DetectedFormat format = detectFormatByMagicBytes(bytes);
        if (format == null) {
            throw ApiException.invalidField(
                    "file", "Invalid image format. Only valid PNG and JPEG images are supported.");
        }

        Dimensions dimensions = decodeAndMeasure(bytes, format);
        return new ValidatedFloorMapImage(
                bytes,
                format.contentType,
                format.extension,
                dimensions.width,
                dimensions.height);
    }

    private static DetectedFormat detectFormatByMagicBytes(byte[] bytes) {
        if (bytes.length >= 8
                && (bytes[0] & 0xFF) == 0x89
                && bytes[1] == 0x50
                && bytes[2] == 0x4E
                && bytes[3] == 0x47
                && bytes[4] == 0x0D
                && bytes[5] == 0x0A
                && bytes[6] == 0x1A
                && bytes[7] == 0x0A) {
            return DetectedFormat.PNG;
        }
        if (bytes.length >= 3
                && (bytes[0] & 0xFF) == 0xFF
                && (bytes[1] & 0xFF) == 0xD8
                && (bytes[2] & 0xFF) == 0xFF) {
            return DetectedFormat.JPEG;
        }
        return null;
    }

    private static Dimensions decodeAndMeasure(byte[] bytes, DetectedFormat expected) {
        try (ImageInputStream iis = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            if (iis == null) {
                throw ApiException.invalidField("file", "Invalid image format; could not read image stream.");
            }
            Iterator<ImageReader> readers = ImageIO.getImageReadersByFormatName(expected.imageIoFormat);
            if (!readers.hasNext()) {
                throw ApiException.invalidField("file", "Unsupported image format: " + expected.imageIoFormat);
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(iis, true, true);
                BufferedImage image = reader.read(0);
                if (image == null || image.getWidth() <= 0 || image.getHeight() <= 0) {
                    throw ApiException.invalidField("file", "Invalid image format; image has invalid dimensions.");
                }
                return new Dimensions(image.getWidth(), image.getHeight());
            } finally {
                reader.dispose();
            }
        } catch (ApiException ex) {
            throw ex;
        } catch (IOException | RuntimeException ex) {
            throw ApiException.invalidField("file", "Invalid image format; file could not be decoded as PNG/JPEG.");
        }
    }

    private enum DetectedFormat {
        PNG("image/png", "png", "png"),
        JPEG("image/jpeg", "jpg", "jpeg");

        private final String contentType;
        private final String extension;
        private final String imageIoFormat;

        DetectedFormat(String contentType, String extension, String imageIoFormat) {
            this.contentType = contentType;
            this.extension = extension;
            this.imageIoFormat = imageIoFormat;
        }
    }

    private record Dimensions(int width, int height) {
    }
}
