package io.github.nemios11.cvgenerator;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Development layout: actuator on the application port (no management.server.port).
 * Spring Boot then defines local.management.port as an alias of the server port; the
 * management chain of SecurityConfig must not take it for the internal port and open
 * the API. Real HTTP on a real port: MockMvc has no local port and would not see it.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers(disabledWithoutDocker = true)
class SinglePortSecurityIntegrationTest {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:18-alpine");

    @MockitoBean
    JwtDecoder jwtDecoder;

    @Value("${local.server.port}")
    int serverPort;

    private final HttpClient http = HttpClient.newHttpClient();

    private int status(String path) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + serverPort + path)).build(),
                HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    @Test
    void apiStillRequiresAToken() throws Exception {
        assertThat(status("/api/me")).isEqualTo(401);
        assertThat(status("/api/profile")).isEqualTo(401);
    }

    @Test
    void healthStaysPublic() throws Exception {
        assertThat(status("/actuator/health")).isEqualTo(200);
    }
}
