package com.alloca.floormap.domain;

/** Result of validating a floor map upload by size, magic bytes, and raster image decoding. */
public record ValidatedFloorMapImage(
        byte[] bytes,
        String contentType,
        String extension,
        int width,
        int height) {
}
