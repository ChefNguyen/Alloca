FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --chown=10001:10001 backend/target/alloca-backend.jar /app/alloca.jar
USER 10001:10001
ENTRYPOINT ["java", "-jar", "/app/alloca.jar"]
