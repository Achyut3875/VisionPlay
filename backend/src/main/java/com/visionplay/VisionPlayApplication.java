package com.visionplay;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class VisionPlayApplication {
    public static void main(String[] args) {
        SpringApplication.run(VisionPlayApplication.class, args);
    }
}
