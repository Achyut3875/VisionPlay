# Multi-stage Java 21 Spring Boot container for VisionPlay Multiplayer & Vision API
FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder
WORKDIR /app

# Cache Maven dependencies first
COPY backend/pom.xml ./pom.xml
RUN mvn -B dependency:go-offline

COPY backend/src ./src
RUN mvn -B clean package -DskipTests

FROM eclipse-temurin:21-jre-alpine AS runner
WORKDIR /app
ENV PORT=3000

COPY --from=builder /app/target/*.jar ./app.jar

EXPOSE 3000
# Tuned memory flags for Render 512MB container + fast startup
ENTRYPOINT ["java", "-XX:+UseSerialGC", "-Xms96m", "-Xmx320m", "-jar", "app.jar"]
