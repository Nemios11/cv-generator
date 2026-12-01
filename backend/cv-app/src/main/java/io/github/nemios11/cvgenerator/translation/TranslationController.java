package io.github.nemios11.cvgenerator.translation;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Machine translation of CV texts between Italian and English (ADR 0009).
 * The texts go to the translation service of the same environment and are
 * neither stored nor logged; the result is a draft the user reviews.
 */
@RestController
@RequestMapping("/api/translate")
@Tag(name = "Translation", description = "Italian <-> English machine translation of CV texts")
public class TranslationController {

    private final TranslationClient client;

    public TranslationController(TranslationClient client) {
        this.client = client;
    }

    @Schema(name = "TranslationRequest")
    public record TranslationRequest(
            @Schema(allowableValues = {"it", "en"}) String from,
            @Schema(allowableValues = {"it", "en"}) String to,
            @Schema(maxLength = TranslationClient.MAX_TEXT_LENGTH,
                    description = "At most " + TranslationClient.MAX_TEXTS + " texts") List<String> texts) {}

    @Schema(name = "TranslationResult")
    public record TranslationResult(@Schema(description = "Same order and length as the request") List<String> texts) {}

    @PostMapping
    @Operation(summary = "Translate texts",
            description = "400 for invalid input, 503 when the translation service is unavailable.")
    public TranslationResult translate(@RequestBody TranslationRequest body) {
        return new TranslationResult(client.translate(body.from(), body.to(), body.texts()));
    }
}
