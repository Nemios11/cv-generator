package io.github.nemios11.cvgenerator.translation;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.BufferingClientHttpRequestFactory;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Client of the translation service (translator/). Requests are validated
 * here first, with the same limits, so a bad request never leaves the API.
 * Error messages never contain the texts.
 */
@Component
public class TranslationClient {

    public static final int MAX_TEXTS = 300;
    public static final int MAX_TEXT_LENGTH = 5_000;
    public static final int MAX_TOTAL_LENGTH = 60_000;
    private static final Set<String> LANGUAGES = Set.of("it", "en");

    private final RestClient http;

    public TranslationClient(@Value("${cv.translator.url}") String baseUrl) {
        // HTTP/1.1 and a buffered body (Content-Length, not chunked): the
        // service is a plain standard-library HTTP server.
        HttpClient client = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(2))
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(client);
        // A full profile is a few hundred short texts: seconds on a CPU.
        factory.setReadTimeout(Duration.ofSeconds(90));
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(new BufferingClientHttpRequestFactory(factory))
                .build();
    }

    public List<String> translate(String from, String to, List<String> texts) {
        if (from == null || to == null || !LANGUAGES.contains(from) || !LANGUAGES.contains(to) || from.equals(to)) {
            throw new InvalidTranslationRequestException("from/to", "must be \"it\" and \"en\" (either way)");
        }
        if (texts == null || texts.stream().anyMatch(t -> t == null)) {
            throw new InvalidTranslationRequestException("texts", "must be a list of strings");
        }
        if (texts.size() > MAX_TEXTS) {
            throw new InvalidTranslationRequestException("texts", "at most " + MAX_TEXTS + " texts");
        }
        if (texts.stream().anyMatch(t -> t.length() > MAX_TEXT_LENGTH)) {
            throw new InvalidTranslationRequestException("texts", "each at most " + MAX_TEXT_LENGTH + " characters");
        }
        if (texts.stream().mapToInt(String::length).sum() > MAX_TOTAL_LENGTH) {
            throw new InvalidTranslationRequestException("texts", "at most " + MAX_TOTAL_LENGTH + " characters in total");
        }
        if (texts.isEmpty()) {
            return List.of();
        }
        Result result;
        try {
            result = http.post()
                    .uri("/translate")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("from", from, "to", to, "texts", texts))
                    .retrieve()
                    .body(Result.class);
        } catch (RestClientException e) {
            // Connection refused, timeout, 5xx: the exception text may quote the
            // response, so only its type is kept.
            throw new TranslationUnavailableException(e.getClass().getSimpleName());
        }
        if (result == null || result.texts() == null || result.texts().size() != texts.size()) {
            throw new TranslationUnavailableException("unexpected response");
        }
        return result.texts();
    }

    record Result(List<String> texts) {}

    public static class InvalidTranslationRequestException extends RuntimeException {
        private final String field;

        public InvalidTranslationRequestException(String field, String reason) {
            super(reason);
            this.field = field;
        }

        public String field() {
            return field;
        }
    }

    public static class TranslationUnavailableException extends RuntimeException {
        public TranslationUnavailableException(String cause) {
            super("translation service unavailable: " + cause);
        }
    }
}
