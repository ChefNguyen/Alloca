package com.alloca.floormap.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.context.PropertyPlaceholderAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class AwsFloorMapProfileWiringTest {

    private final ApplicationContextRunner contextRunner = new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(PropertyPlaceholderAutoConfiguration.class))
            .withUserConfiguration(AwsFloorMapStorage.class, HybridFloorMapStorage.class)
            .withBean(Clock.class, Clock::systemUTC);

    @Test
    void awsProfileActivatesOnlyAwsFloorMapStorage() {
        contextRunner
                .withPropertyValues(
                        "spring.profiles.active=aws",
                        "FLOOR_MAP_S3_BUCKET=alloca-demo-maps",
                        "ALLOCA_VIEWER_ORIGIN=https://alloca.example.com",
                        "AWS_REGION=ap-southeast-1")
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    assertThat(context).hasSingleBean(FloorMapStorage.class);
                    assertThat(context).hasSingleBean(AwsFloorMapStorage.class);
                    assertThat(context).doesNotHaveBean(HybridFloorMapStorage.class);
                });
    }

    @Test
    void awsProfileFailsFastWhenViewerOriginIsNotHttps() {
        contextRunner
                .withPropertyValues(
                        "spring.profiles.active=aws",
                        "FLOOR_MAP_S3_BUCKET=alloca-demo-maps",
                        "ALLOCA_VIEWER_ORIGIN=http://alloca.example.com",
                        "AWS_REGION=ap-southeast-1")
                .run(context -> assertThat(context).hasFailed());
    }

    @Test
    void awsProfileFailsFastWhenBucketIsMissing() {
        contextRunner
                .withPropertyValues(
                        "spring.profiles.active=aws",
                        "ALLOCA_VIEWER_ORIGIN=https://alloca.example.com",
                        "AWS_REGION=ap-southeast-1")
                .run(context -> assertThat(context).hasFailed());
    }

    @Test
    void defaultProfileActivatesOnlyHybridFloorMapStorage() {
        contextRunner.run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context).hasSingleBean(FloorMapStorage.class);
            assertThat(context).hasSingleBean(HybridFloorMapStorage.class);
            assertThat(context).doesNotHaveBean(AwsFloorMapStorage.class);
        });
    }
}
