package com.visionplay.controller;

import com.visionplay.ws.GameRoomWebSocketHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
public class RootController {

    private final GameRoomWebSocketHandler roomHandler;

    public RootController(GameRoomWebSocketHandler roomHandler) {
        this.roomHandler = roomHandler;
    }

    @GetMapping("/")
    public Map<String, Object> index() {
        Map<String, Object> info = new LinkedHashMap<>();
        info.put("service", "VisionPlay Spring Boot Backend");
        info.put("status", "ok");
        info.put("websocket", "/ws");
        info.put("health", "/api/health");
        info.putAll(roomHandler.getStats());
        return info;
    }
}
