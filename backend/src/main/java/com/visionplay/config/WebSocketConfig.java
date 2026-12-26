package com.visionplay.config;

import com.visionplay.ws.GameRoomWebSocketHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.standard.ServletServerContainerFactoryBean;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    private final GameRoomWebSocketHandler roomHandler;

    public WebSocketConfig(GameRoomWebSocketHandler roomHandler) {
        this.roomHandler = roomHandler;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(roomHandler, "/ws")
                .setAllowedOrigins("*");
    }

    @Bean
    public ServletServerContainerFactoryBean createWebSocketContainer() {
        ServletServerContainerFactoryBean container = new ServletServerContainerFactoryBean();
        // 512 KB text buffer so synced level JSON & snapshots never overflow Tomcat's default 8 KB limit
        container.setMaxTextMessageBufferSize(524_288);
        container.setMaxBinaryMessageBufferSize(524_288);
        container.setMaxSessionIdleTimeout(15 * 60 * 1000L);
        return container;
    }
}
