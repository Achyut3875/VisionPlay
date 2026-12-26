package com.visionplay.ws;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.io.IOException;
import java.security.SecureRandom;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

@Component
public class GameRoomWebSocketHandler extends TextWebSocketHandler {

    private static final String ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int MAX_ROOMS = 500;
    private static final long ROOM_IDLE_TTL_MS = 30 * 60 * 1000L;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final ObjectMapper mapper = new ObjectMapper();
    private final Map<String, GameRoom> rooms = new ConcurrentHashMap<>();
    private final Map<String, String> sessionToRoom = new ConcurrentHashMap<>();

    public static class PlayerEntry {
        public final String clientId;
        public final String name;
        public final String slot;
        public final String team;
        public final WebSocketSession session;

        public PlayerEntry(String clientId, String name, String slot, String team, WebSocketSession session) {
            this.clientId = clientId;
            this.name = name;
            this.slot = slot;
            this.team = team;
            this.session = session;
        }
    }

    public static class GameRoom {
        public final String code;
        public volatile String hostId;
        public volatile String playMode;
        public volatile String genre;
        public volatile JsonNode level;
        public volatile long lastActivity;
        public final Map<String, PlayerEntry> players = new ConcurrentHashMap<>();

        public GameRoom(String code, String hostId, String playMode, String genre, JsonNode level) {
            this.code = code;
            this.hostId = hostId;
            this.playMode = playMode;
            this.genre = genre;
            this.level = level;
            this.lastActivity = System.currentTimeMillis();
        }
    }

    public Map<String, Object> getStats() {
        int onlinePlayers = rooms.values().stream()
                .mapToInt(r -> r.players.size())
                .sum();
        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("activeRooms", rooms.size());
        stats.put("onlinePlayers", onlinePlayers);
        stats.put("maxRooms", MAX_ROOMS);
        return stats;
    }

    @Scheduled(fixedRate = 300_000)
    public void cleanupIdleRooms() {
        long now = System.currentTimeMillis();
        rooms.entrySet().removeIf(entry -> {
            GameRoom room = entry.getValue();
            return room.players.isEmpty() || (now - room.lastActivity) > ROOM_IDLE_TTL_MS;
        });
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        ObjectNode welcome = mapper.createObjectNode();
        welcome.put("type", "welcome");
        welcome.put("clientId", session.getId());
        welcome.set("stats", mapper.valueToTree(getStats()));
        safeSend(session, welcome);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        JsonNode msg;
        try {
            msg = mapper.readTree(message.getPayload());
        } catch (Exception e) {
            return;
        }

        String type = msg.path("type").asText("");
        switch (type) {
            case "create_room" -> handleCreateRoom(session, msg);
            case "join_room" -> handleJoinRoom(session, msg);
            case "leave_room" -> leaveRoom(session);
            case "client_input" -> handleClientInput(session, msg);
            case "host_state" -> handleHostState(session, msg);
            case "sync_config" -> handleSyncConfig(session, msg);
            case "rematch" -> handleRematch(session);
            default -> {
                // Ignore unknown packet types
            }
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        leaveRoom(session);
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        leaveRoom(session);
    }

    private void handleCreateRoom(WebSocketSession session, JsonNode msg) {
        if (rooms.size() >= MAX_ROOMS) {
            sendError(session, "Server room capacity reached. Try again shortly.");
            return;
        }

        leaveRoom(session);

        String code = generateRoomCode();
        String playMode = "2v2".equals(msg.path("playMode").asText("1v1")) ? "2v2" : "1v1";
        String genre = "shooter".equals(msg.path("genre").asText("arcade")) ? "shooter" : "arcade";
        String playerName = sanitizeName(msg.path("name").asText("Player 1"), "Player 1");
        JsonNode level = msg.has("level") && !msg.get("level").isNull() ? msg.get("level") : null;

        GameRoom room = new GameRoom(code, session.getId(), playMode, genre, level);
        room.players.put(session.getId(), new PlayerEntry(session.getId(), playerName, "p1", "blue", session));

        rooms.put(code, room);
        sessionToRoom.put(session.getId(), code);

        ObjectNode joined = mapper.createObjectNode();
        joined.put("type", "room_joined");
        joined.put("code", code);
        joined.put("slot", "p1");
        joined.put("team", "blue");
        joined.put("isHost", true);
        joined.put("playMode", room.playMode);
        joined.put("genre", room.genre);
        if (room.level != null) {
            joined.set("level", room.level);
        }
        joined.set("roster", serializeRoster(room));
        safeSend(session, joined);
    }

    private void handleJoinRoom(WebSocketSession session, JsonNode msg) {
        String code = msg.path("code").asText("").trim().toUpperCase();
        if (code.length() > 6) code = code.substring(0, 6);

        GameRoom room = rooms.get(code);
        if (room == null) {
            sendError(session, "Room \"" + code + "\" not found. Check the 4-letter code.");
            return;
        }

        leaveRoom(session);

        String slot;
        synchronized (room) {
            slot = pickOpenSlot(room);
            if (slot == null) {
                int cap = "2v2".equals(room.playMode) ? 4 : 2;
                sendError(session, "Room \"" + code + "\" is full (" + cap + "/" + cap + " players).");
                return;
            }
            String team = ("p1".equals(slot) || "p3".equals(slot)) ? "blue" : "red";
            String fallbackName = "Player " + slot.substring(1);
            String playerName = sanitizeName(msg.path("name").asText(fallbackName), fallbackName);

            room.players.put(session.getId(), new PlayerEntry(session.getId(), playerName, slot, team, session));
            room.lastActivity = System.currentTimeMillis();
            sessionToRoom.put(session.getId(), code);

            ArrayNode roster = serializeRoster(room);

            ObjectNode joined = mapper.createObjectNode();
            joined.put("type", "room_joined");
            joined.put("code", code);
            joined.put("slot", slot);
            joined.put("team", team);
            joined.put("isHost", false);
            joined.put("playMode", room.playMode);
            joined.put("genre", room.genre);
            if (room.level != null) {
                joined.set("level", room.level);
            }
            joined.set("roster", roster);
            safeSend(session, joined);

            ObjectNode rosterUpdate = mapper.createObjectNode();
            rosterUpdate.put("type", "roster_update");
            rosterUpdate.put("code", code);
            rosterUpdate.put("hostId", room.hostId);
            rosterUpdate.set("roster", roster);
            broadcastRoom(room, rosterUpdate, session.getId());
        }
    }

    private void handleClientInput(WebSocketSession session, JsonNode msg) {
        GameRoom room = getRoomForSession(session);
        if (room == null) return;
        PlayerEntry sender = room.players.get(session.getId());
        if (sender == null) return;
        room.lastActivity = System.currentTimeMillis();

        PlayerEntry host = room.players.get(room.hostId);
        if (host != null && !host.clientId.equals(session.getId())) {
            ObjectNode out = mapper.createObjectNode();
            out.put("type", "remote_input");
            out.put("slot", sender.slot);
            out.set("input", msg.path("input"));
            safeSend(host.session, out);
        }
    }

    private void handleHostState(WebSocketSession session, JsonNode msg) {
        GameRoom room = getRoomForSession(session);
        if (room == null || !session.getId().equals(room.hostId)) return;
        room.lastActivity = System.currentTimeMillis();

        ObjectNode out = mapper.createObjectNode();
        out.put("type", "state_snapshot");
        out.set("state", msg.path("state"));
        broadcastRoom(room, out, session.getId());
    }

    private void handleSyncConfig(WebSocketSession session, JsonNode msg) {
        GameRoom room = getRoomForSession(session);
        if (room == null || !session.getId().equals(room.hostId)) return;
        room.lastActivity = System.currentTimeMillis();

        if (msg.has("level") && !msg.get("level").isNull()) {
            room.level = msg.get("level");
        }
        String g = msg.path("genre").asText("");
        if ("arcade".equals(g) || "shooter".equals(g)) {
            room.genre = g;
        }
        String pm = msg.path("playMode").asText("");
        if ("1v1".equals(pm) || "2v2".equals(pm)) {
            room.playMode = pm;
        }

        ObjectNode out = mapper.createObjectNode();
        out.put("type", "config_updated");
        if (room.level != null) {
            out.set("level", room.level);
        }
        out.put("genre", room.genre);
        out.put("playMode", room.playMode);
        broadcastRoom(room, out, session.getId());
    }

    private void handleRematch(WebSocketSession session) {
        GameRoom room = getRoomForSession(session);
        if (room == null || !session.getId().equals(room.hostId)) return;
        room.lastActivity = System.currentTimeMillis();

        ObjectNode out = mapper.createObjectNode();
        out.put("type", "rematch");
        broadcastRoom(room, out, session.getId());
    }

    private void leaveRoom(WebSocketSession session) {
        String code = sessionToRoom.remove(session.getId());
        if (code == null) return;
        GameRoom room = rooms.get(code);
        if (room == null) return;

        synchronized (room) {
            room.players.remove(session.getId());
            if (room.players.isEmpty()) {
                rooms.remove(code);
                return;
            }
            if (session.getId().equals(room.hostId)) {
                PlayerEntry nextHost = room.players.values().iterator().next();
                room.hostId = nextHost.clientId;
            }
            ObjectNode rosterUpdate = mapper.createObjectNode();
            rosterUpdate.put("type", "roster_update");
            rosterUpdate.put("code", code);
            rosterUpdate.put("hostId", room.hostId);
            rosterUpdate.set("roster", serializeRoster(room));
            broadcastRoom(room, rosterUpdate, null);
        }
    }

    private GameRoom getRoomForSession(WebSocketSession session) {
        String code = sessionToRoom.get(session.getId());
        return code == null ? null : rooms.get(code);
    }

    private String pickOpenSlot(GameRoom room) {
        Set<String> used = room.players.values().stream()
                .map(p -> p.slot)
                .collect(Collectors.toSet());
        List<String> slots = "2v2".equals(room.playMode)
                ? List.of("p1", "p2", "p3", "p4")
                : List.of("p1", "p2");
        for (String slot : slots) {
            if (!used.contains(slot)) return slot;
        }
        return null;
    }

    private ArrayNode serializeRoster(GameRoom room) {
        ArrayNode arr = mapper.createArrayNode();
        for (PlayerEntry p : room.players.values()) {
            ObjectNode node = mapper.createObjectNode();
            node.put("clientId", p.clientId);
            node.put("name", p.name);
            node.put("slot", p.slot);
            node.put("team", p.team);
            node.put("isHost", p.clientId.equals(room.hostId));
            arr.add(node);
        }
        return arr;
    }

    private String generateRoomCode() {
        for (int attempt = 0; attempt < 40; attempt++) {
            StringBuilder sb = new StringBuilder(4);
            for (int i = 0; i < 4; i++) {
                sb.append(ROOM_ALPHABET.charAt(RANDOM.nextInt(ROOM_ALPHABET.length())));
            }
            String candidate = sb.toString();
            if (!rooms.containsKey(candidate)) return candidate;
        }
        return "R" + Long.toString(System.currentTimeMillis(), 36).toUpperCase().substring(0, 3);
    }

    private String sanitizeName(String raw, String fallback) {
        String trimmed = raw == null ? "" : raw.trim();
        if (trimmed.isEmpty()) return fallback;
        return trimmed.length() > 18 ? trimmed.substring(0, 18) : trimmed;
    }

    private void broadcastRoom(GameRoom room, JsonNode payload, String excludeClientId) {
        for (PlayerEntry p : room.players.values()) {
            if (excludeClientId != null && excludeClientId.equals(p.clientId)) continue;
            safeSend(p.session, payload);
        }
    }

    private void sendError(WebSocketSession session, String message) {
        ObjectNode err = mapper.createObjectNode();
        err.put("type", "error");
        err.put("message", message);
        safeSend(session, err);
    }

    private void safeSend(WebSocketSession session, JsonNode payload) {
        if (session == null || !session.isOpen()) return;
        try {
            String json = mapper.writeValueAsString(payload);
            synchronized (session) {
                if (session.isOpen()) {
                    session.sendMessage(new TextMessage(json));
                }
            }
        } catch (IOException ignored) {
            // Ignore transient write errors on closing sessions
        }
    }
}
