package com.visionplay.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.visionplay.service.VisionService;
import com.visionplay.ws.GameRoomWebSocketHandler;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class ApiController {

    private final VisionService visionService;
    private final GameRoomWebSocketHandler roomHandler;

    public ApiController(VisionService visionService, GameRoomWebSocketHandler roomHandler) {
        this.visionService = visionService;
        this.roomHandler = roomHandler;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("ok", true);
        res.put("backend", "java-spring-boot");
        res.put("geminiConfigured", visionService.isGeminiConfigured());
        res.putAll(roomHandler.getStats());
        return res;
    }

    @GetMapping("/rooms/stats")
    public Map<String, Object> roomStats() {
        return roomHandler.getStats();
    }

    @PostMapping("/vision")
    public ResponseEntity<ObjectNode> analyzeSketch(@RequestBody JsonNode body) {
        if (body == null || (!body.has("imageBase64") && !body.has("clientFallbackData"))) {
            return ResponseEntity.badRequest().build();
        }
        ObjectNode result = visionService.processVisionRequest(body);
        return ResponseEntity.ok(result);
    }
}
