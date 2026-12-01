package io.github.nemios11.cvgenerator.translation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sun.net.httpserver.HttpServer;
import io.github.nemios11.cvgenerator.security.SecurityConfig;
import io.github.nemios11.cvgenerator.web.ApiExceptionHandler;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** /api/translate against a fake translation service on a local port. */
@WebMvcTest(TranslationController.class)
@Import({SecurityConfig.class, ApiExceptionHandler.class, TranslationClient.class})
class TranslationControllerTest {

    /** What the fake service answers: status and body. */
    static final AtomicInteger STATUS = new AtomicInteger(200);
    static final AtomicReference<String> RESPONSE = new AtomicReference<>();
    static final AtomicReference<String> RECEIVED = new AtomicReference<>();
    static final HttpServer FAKE = start();

    static HttpServer start() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/translate", exchange -> {
                // The real service needs Content-Length (no chunked bodies).
                RECEIVED.set(exchange.getRequestHeaders().getFirst("Content-Length") == null
                        ? "NO CONTENT-LENGTH"
                        : new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                byte[] body = RESPONSE.get().getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(STATUS.get(), body.length);
                exchange.getResponseBody().write(body);
                exchange.close();
            });
            server.start();
            return server;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void translatorUrl(DynamicPropertyRegistry registry) {
        registry.add("cv.translator.url", () -> "http://127.0.0.1:" + FAKE.getAddress().getPort());
    }

    @AfterAll
    static void stop() {
        FAKE.stop(0);
    }

    @Autowired
    MockMvc mvc;

    @MockitoBean
    JwtDecoder jwtDecoder;

    @BeforeEach
    void reset() {
        STATUS.set(200);
        RESPONSE.set("{\"texts\": [\"Backend developer\", \"\"]}");
        RECEIVED.set(null);
    }

    static MockHttpServletRequestBuilder translate(String body) {
        return post("/api/translate").contentType(MediaType.APPLICATION_JSON).content(body);
    }

    @Test
    void requiresAuthentication() throws Exception {
        mvc.perform(translate("{\"from\": \"it\", \"to\": \"en\", \"texts\": [\"x\"]}"))
                .andExpect(status().isUnauthorized());
        assertThat(RECEIVED.get()).isNull();
    }

    @Test
    void forwardsTheTextsAndReturnsTheTranslations() throws Exception {
        mvc.perform(translate("{\"from\": \"it\", \"to\": \"en\", \"texts\": [\"Sviluppatore backend\", \"\"]}")
                        .with(jwt()))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"texts\": [\"Backend developer\", \"\"]}"));
        assertThat(RECEIVED.get()).contains("\"from\":\"it\"", "\"to\":\"en\"", "Sviluppatore backend");
    }

    @Test
    void invalidRequestsNeverReachTheService() throws Exception {
        mvc.perform(translate("{\"from\": \"it\", \"to\": \"it\", \"texts\": [\"x\"]}").with(jwt()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Invalid translation request"));
        mvc.perform(translate("{\"from\": \"it\", \"to\": \"en\", \"texts\": [\"" + "x".repeat(5_001) + "\"]}")
                        .with(jwt()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.field").value("texts"));
        assertThat(RECEIVED.get()).isNull();
    }

    @Test
    void serviceErrorsBecome503WithoutTheirDetails() throws Exception {
        STATUS.set(500);
        RESPONSE.set("{\"error\": \"secret detail Sviluppatore\"}");
        mvc.perform(translate("{\"from\": \"it\", \"to\": \"en\", \"texts\": [\"Sviluppatore\"]}").with(jwt()))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.title").value("Translation unavailable"))
                .andExpect(content().string(org.hamcrest.Matchers.not(
                        org.hamcrest.Matchers.containsString("Sviluppatore"))));
    }

    @Test
    void aResponseOfTheWrongLengthIsRejected() throws Exception {
        RESPONSE.set("{\"texts\": [\"only one\"]}");
        mvc.perform(translate("{\"from\": \"en\", \"to\": \"it\", \"texts\": [\"a\", \"b\"]}").with(jwt()))
                .andExpect(status().isServiceUnavailable());
    }
}
