package io.github.nemios11.cvgenerator.variant;

import io.github.nemios11.cvgenerator.domain.UserId;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Language;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Template;
import io.github.nemios11.cvgenerator.domain.variant.InvalidVariantException;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * JSON representation of a CV variant, used by the REST API and as the stored
 * document. Language and template are lower case ({@code "it"}, {@code "ats"},
 * {@code "portfolio"}). How a Portfolio template is stored is in JdbcVariantStore.
 */
@Schema(name = "Variant")
public record VariantDto(
        @Schema(accessMode = Schema.AccessMode.READ_ONLY) UUID id,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, maxLength = CvVariant.NAME_LENGTH,
                example = "Backend Java") String name,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, allowableValues = {"it", "en"}) String language,
        @Schema(allowableValues = {"ats", "portfolio"}, defaultValue = "ats") String template,
        @Schema(description = "Replaces the profile headline in this CV; omit to use the profile one") String headline,
        @Schema(description = "Replaces the profile summary in this CV; omit to use the profile one") String summary,
        @Schema(description = "Ids of profile entries or list items left out of this CV") List<UUID> hidden,
        @Schema(description = "Entry ids in the order this CV shows them; others follow in profile order")
                List<UUID> order) {

    /** Bump when the stored document changes in a way that needs a migration. */
    public static final int SCHEMA_VERSION = 1;

    public CvVariant toDomain(UUID id, UserId owner) {
        return new CvVariant(id, owner, name, language(language), template(template), headline, summary,
                hidden == null ? null : new java.util.HashSet<>(hidden), order);
    }

    public static VariantDto of(CvVariant v) {
        return new VariantDto(v.id(), v.name(), v.language().name().toLowerCase(Locale.ROOT),
                v.template().name().toLowerCase(Locale.ROOT), v.headline(), v.summary(),
                v.hidden().stream().sorted().toList(), v.order());
    }

    private static Language language(String value) {
        if (value == null || value.isBlank()) {
            return null; // the domain reports "language is required"
        }
        return switch (value.strip().toLowerCase(Locale.ROOT)) {
            case "it" -> Language.IT;
            case "en" -> Language.EN;
            default -> throw new InvalidVariantException("language", "must be \"it\" or \"en\"");
        };
    }

    private static Template template(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return switch (value.strip().toLowerCase(Locale.ROOT)) {
            case "ats" -> Template.ATS;
            case "portfolio" -> Template.PORTFOLIO;
            default -> throw new InvalidVariantException("template", "must be \"ats\" or \"portfolio\"");
        };
    }
}
