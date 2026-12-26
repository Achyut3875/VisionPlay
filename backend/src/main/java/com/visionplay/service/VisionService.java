package com.visionplay.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

@Service
public class VisionService {

    private static final Logger log = LoggerFactory.getLogger(VisionService.class);
    private static final List<String> GEMINI_MODELS = List.of("gemini-2.5-flash", "gemini-2.0-flash");

    private static final String SYSTEM_PROMPT = """
            You are VisionPlay's level parser. Analyze the uploaded hand-drawn sketch and return ONLY valid JSON matching the schema below. All coordinates must be normalized integers from 0 to 1000 (where x=0 is left, x=1000 is right, y=0 is top, y=1000 is bottom).

            Rules:
            - Detect black/dark horizontal or rectangular shapes as "platforms".
            - Detect red shapes, spikes, or wavy lines as "hazards" (or enemy targets in shooter mode).
            - Detect a blue circle or letter 'S' as "spawn" (default to {x: 100, y: 700} if missing).
            - Detect a green star, flag, or circle as "goal" (default to {x: 900, y: 200} if missing).
            - Detect yellow circles as "coins".
            - If the drawing clearly contains a gun, blaster, cannon, or stick figure holding a weapon, set "gameType" to "shooter". Otherwise, default to "arcade".
            - Ensure there is always a solid floor platform near the bottom if the drawing leaves the bottom open so the player doesn't immediately fall out of bounds.

            Return JSON in this exact format:
            {
              "gameType": "arcade",
              "spawn": { "x": 100, "y": 700 },
              "goal": { "x": 900, "y": 200 },
              "platforms": [{ "x": 50, "y": 800, "w": 300, "h": 40 }],
              "hazards": [{ "x": 400, "y": 850, "w": 120, "h": 40 }],
              "coins": [{ "x": 250, "y": 650 }]
            }""";

    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    public boolean isGeminiConfigured() {
        String key = getApiKey();
        return key != null && !key.isBlank() && !key.equalsIgnoreCase("skip") && !key.equalsIgnoreCase("none");
    }

    private String getApiKey() {
        return System.getenv("GEMINI_API_KEY");
    }

    public ObjectNode processVisionRequest(JsonNode body) {
        String imageBase64 = body.path("imageBase64").asText("");
        String mimeType = body.path("mimeType").asText("image/jpeg");
        String modePreference = body.path("modePreference").asText("auto");
        JsonNode clientFallback = body.path("clientFallbackData");

        if (imageBase64.contains(",")) {
            imageBase64 = imageBase64.substring(imageBase64.indexOf(',') + 1);
        }

        if (isGeminiConfigured() && !imageBase64.isBlank()) {
            try {
                GeminiResult result = callGeminiVision(imageBase64, mimeType, getApiKey().trim());
                ObjectNode sanitized = sanitizeLevelData(result.parsed(), modePreference);
                sanitized.put("source", "gemini:" + result.model());
                return sanitized;
            } catch (Exception ex) {
                log.warn("[VisionPlay] Gemini Vision unavailable, using local CV fallback: {}", ex.getMessage());
            }
        }

        if (clientFallback != null && clientFallback.isObject()) {
            ObjectNode sanitized = sanitizeLevelData(clientFallback, modePreference);
            sanitized.put("source", "local-cv");
            return sanitized;
        }

        ObjectNode fallback = sanitizeLevelData(mapper.createObjectNode(), modePreference);
        fallback.put("source", "fallback-default");
        return fallback;
    }

    private record GeminiResult(JsonNode parsed, String model) {}

    private GeminiResult callGeminiVision(String base64Data, String mimeType, String apiKey) throws Exception {
        Exception lastErr = null;
        for (String model : GEMINI_MODELS) {
            try {
                String url = "https://generativelanguage.googleapis.com/v1beta/models/" + model
                        + ":generateContent?key=" + URLEncoder.encode(apiKey, StandardCharsets.UTF_8);

                ObjectNode reqBody = mapper.createObjectNode();
                ArrayNode contents = reqBody.putArray("contents");
                ObjectNode content = contents.addObject();
                content.put("role", "user");
                ArrayNode parts = content.putArray("parts");
                parts.addObject().put("text", SYSTEM_PROMPT);
                ObjectNode inlineData = parts.addObject().putObject("inline_data");
                inlineData.put("mime_type", mimeType.isBlank() ? "image/jpeg" : mimeType);
                inlineData.put("data", base64Data);

                ObjectNode genConfig = reqBody.putObject("generationConfig");
                genConfig.put("temperature", 0.15);
                genConfig.put("responseMimeType", "application/json");
                genConfig.set("responseSchema", buildResponseSchema());

                HttpRequest request = HttpRequest.newBuilder()
                        .uri(URI.create(url))
                        .timeout(Duration.ofSeconds(25))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(reqBody)))
                        .build();

                HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
                if (response.statusCode() < 200 || response.statusCode() >= 300) {
                    lastErr = new RuntimeException("Gemini " + model + " HTTP " + response.statusCode());
                    continue;
                }

                JsonNode payload = mapper.readTree(response.body());
                String text = payload.path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("");
                if (text.isBlank()) {
                    lastErr = new RuntimeException("Gemini " + model + " returned empty text");
                    continue;
                }
                return new GeminiResult(mapper.readTree(text), model);
            } catch (Exception ex) {
                lastErr = ex;
            }
        }
        throw lastErr != null ? lastErr : new RuntimeException("Gemini Vision call failed");
    }

    private ObjectNode buildResponseSchema() {
        ObjectNode root = mapper.createObjectNode();
        root.put("type", "OBJECT");
        ObjectNode props = root.putObject("properties");

        ObjectNode gameType = props.putObject("gameType");
        gameType.put("type", "STRING");
        gameType.putArray("enum").add("arcade").add("shooter");

        props.set("spawn", pointSchema());
        props.set("goal", pointSchema());
        props.set("platforms", rectArraySchema());
        props.set("hazards", rectArraySchema());
        props.set("coins", pointArraySchema());

        root.putArray("required")
                .add("gameType").add("spawn").add("goal")
                .add("platforms").add("hazards").add("coins");
        return root;
    }

    private ObjectNode pointSchema() {
        ObjectNode obj = mapper.createObjectNode();
        obj.put("type", "OBJECT");
        ObjectNode props = obj.putObject("properties");
        props.putObject("x").put("type", "INTEGER");
        props.putObject("y").put("type", "INTEGER");
        obj.putArray("required").add("x").add("y");
        return obj;
    }

    private ObjectNode pointArraySchema() {
        ObjectNode arr = mapper.createObjectNode();
        arr.put("type", "ARRAY");
        arr.set("items", pointSchema());
        return arr;
    }

    private ObjectNode rectArraySchema() {
        ObjectNode arr = mapper.createObjectNode();
        arr.put("type", "ARRAY");
        ObjectNode item = arr.putObject("items");
        item.put("type", "OBJECT");
        ObjectNode props = item.putObject("properties");
        props.putObject("x").put("type", "INTEGER");
        props.putObject("y").put("type", "INTEGER");
        props.putObject("w").put("type", "INTEGER");
        props.putObject("h").put("type", "INTEGER");
        item.putArray("required").add("x").add("y").add("w").add("h");
        return arr;
    }

    private record RectF(double x, double y, double w, double h) {}
    private record PointF(double x, double y) {}

    private double clamp(double v, double min, double max) {
        if (Double.isNaN(v) || Double.isInfinite(v)) return min;
        return Math.max(min, Math.min(max, v));
    }

    private boolean isThousandScale(JsonNode raw) {
        if (raw == null || !raw.isObject()) return false;
        if (raw.path("spawn").path("x").asDouble(0) > 1.5 || raw.path("spawn").path("y").asDouble(0) > 1.5) return true;
        if (raw.path("goal").path("x").asDouble(0) > 1.5 || raw.path("goal").path("y").asDouble(0) > 1.5) return true;
        for (JsonNode p : raw.path("platforms")) {
            if (p.path("x").asDouble(0) > 1.5 || p.path("y").asDouble(0) > 1.5 || p.path("w").asDouble(0) > 1.5) {
                return true;
            }
        }
        return false;
    }

    private ObjectNode sanitizeLevelData(JsonNode raw, String modePreference) {
        double scale = isThousandScale(raw) ? 1000.0 : 1.0;

        List<RectF> platforms = new ArrayList<>();
        if (raw.path("platforms").isArray()) {
            for (JsonNode p : raw.path("platforms")) {
                if (platforms.size() >= 28) break;
                double x = clamp(p.path("x").asDouble(0) / scale, 0.0, 0.96);
                double y = clamp(p.path("y").asDouble(0.8) / scale, 0.08, 0.95);
                double w = clamp(p.path("w").asDouble(0.2) / scale, 0.04, 1.0 - x);
                double h = clamp(p.path("h").asDouble(0.04) / scale, 0.028, Math.min(0.28, 1.0 - y));
                if (!(w > 0.92 && h > 0.75)) {
                    platforms.add(new RectF(x, y, w, h));
                }
            }
        }

        double spawnX = clamp(raw.has("spawn") ? raw.path("spawn").path("x").asDouble(0.1 * scale) / scale : 0.1, 0.05, 0.95);
        double spawnY = clamp(raw.has("spawn") ? raw.path("spawn").path("y").asDouble(0.7 * scale) / scale : 0.7, 0.08, 0.86);
        double goalX = clamp(raw.has("goal") ? raw.path("goal").path("x").asDouble(0.9 * scale) / scale : 0.9, 0.05, 0.95);
        double goalY = clamp(raw.has("goal") ? raw.path("goal").path("y").asDouble(0.2 * scale) / scale : 0.2, 0.08, 0.86);

        boolean hasBottomFloor = platforms.stream().anyMatch(p -> p.y >= 0.76 && p.w >= 0.22);
        boolean hasFloorUnderSpawn = platforms.stream()
                .anyMatch(p -> p.x <= spawnX + 0.04 && p.x + p.w >= spawnX - 0.04 && p.y >= spawnY);
        if (!hasBottomFloor) {
            platforms.add(new RectF(0.04, 0.88, 0.92, 0.05));
        } else if (!hasFloorUnderSpawn) {
            double startX = clamp(spawnX - 0.12, 0.02, 0.72);
            platforms.add(new RectF(startX, clamp(spawnY + 0.1, 0.78, 0.9), 0.26, 0.045));
        }

        List<RectF> hazards = new ArrayList<>();
        if (raw.path("hazards").isArray()) {
            for (JsonNode h : raw.path("hazards")) {
                if (hazards.size() >= 18) break;
                double x = clamp(h.path("x").asDouble(0.5) / scale, 0.01, 0.95);
                double y = clamp(h.path("y").asDouble(0.85) / scale, 0.06, 0.94);
                double w = clamp(h.path("w").asDouble(0.06) / scale, 0.03, Math.min(0.45, 1.0 - x));
                double hh = clamp(h.path("h").asDouble(0.04) / scale, 0.03, Math.min(0.25, 1.0 - y));
                hazards.add(new RectF(x, y, w, hh));
            }
        }

        List<PointF> coins = new ArrayList<>();
        if (raw.path("coins").isArray()) {
            for (JsonNode c : raw.path("coins")) {
                if (coins.size() >= 24) break;
                double x = clamp(c.path("x").asDouble(0.5) / scale, 0.05, 0.95);
                double y = clamp(c.path("y").asDouble(0.5) / scale, 0.06, 0.9);
                coins.add(new PointF(x, y));
            }
        }

        String rawType = raw.has("gameType") ? raw.path("gameType").asText("arcade") : raw.path("detectedType").asText("arcade");
        String detectedType = "shooter".equals(rawType) ? "shooter" : "arcade";
        if ("arcade".equals(modePreference) || "shooter".equals(modePreference)) {
            detectedType = modePreference;
        }

        String rawRec = raw.path("recommendedMode").asText("solo");
        String recommendedMode = ("1v1".equals(rawRec) || "2v2".equals(rawRec)) ? rawRec : "solo";

        ObjectNode out = mapper.createObjectNode();
        out.put("gameType", detectedType);
        out.put("detectedType", detectedType);
        out.put("recommendedMode", recommendedMode);
        out.put("weaponDetected", "shooter".equals(detectedType) || raw.path("weaponDetected").asBoolean(false));
        String summary = raw.path("summary").asText("").trim();
        out.put("summary", !summary.isEmpty() ? summary :
                ("shooter".equals(detectedType)
                        ? "Weapon detected — launching 2D Arcade Shooter arena!"
                        : "Sketch parsed into playable 2D Arcade Platformer!"));

        ObjectNode spawnNode = out.putObject("spawn");
        spawnNode.put("x", spawnX);
        spawnNode.put("y", spawnY);

        ObjectNode goalNode = out.putObject("goal");
        goalNode.put("x", goalX);
        goalNode.put("y", goalY);

        ArrayNode platArr = out.putArray("platforms");
        for (RectF p : platforms) {
            ObjectNode n = platArr.addObject();
            n.put("x", p.x);
            n.put("y", p.y);
            n.put("w", p.w);
            n.put("h", p.h);
        }

        ArrayNode hazArr = out.putArray("hazards");
        for (RectF h : hazards) {
            ObjectNode n = hazArr.addObject();
            n.put("x", h.x);
            n.put("y", h.y);
            n.put("w", h.w);
            n.put("h", h.h);
        }

        ArrayNode coinArr = out.putArray("coins");
        for (PointF c : coins) {
            ObjectNode n = coinArr.addObject();
            n.put("x", c.x);
            n.put("y", c.y);
        }

        return out;
    }
}
