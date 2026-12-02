package io.github.nemios11.cvgenerator.domain.variant;

import io.github.nemios11.cvgenerator.domain.UserId;
import io.github.nemios11.cvgenerator.domain.profile.CareerProfile;
import io.github.nemios11.cvgenerator.domain.profile.ProfileLimits;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * A targeted CV derived from the career profile (ADR 0008): one language, one
 * template, an optional headline and summary of its own, and a selection of
 * the profile content.
 *
 * <p>The selection is stored as what to <em>hide</em>, so content added to the
 * profile later appears in every variant until it is hidden there. Ids that no
 * longer exist in the profile (deleted entries) are simply ignored.
 *
 * <ul>
 *   <li>{@code hidden}: ids of entries (any section) or of list items (bullets,
 *       highlights, skills) left out of this CV;</li>
 *   <li>{@code order}: entry ids in the order this CV shows them; within each
 *       section, entries not listed follow in profile order.</li>
 * </ul>
 */
public record CvVariant(
        UUID id,
        UserId owner,
        String name,
        Language language,
        Template template,
        String headline,
        String summary,
        Set<UUID> hidden,
        List<UUID> order) {

    public static final int NAME_LENGTH = 200;
    public static final int MAX_IDS = 2_000;
    public static final int MAX_PER_OWNER = 50;

    /** The languages a CV can be written in. */
    public enum Language { IT, EN }

    /**
     * Layouts: ATS (one column, plain, for CV parsers) and Portfolio (the dark
     * design of the web view, for people). See ADR 0011.
     */
    public enum Template { ATS, PORTFOLIO }

    public CvVariant {
        Objects.requireNonNull(id, "id must not be null");
        Objects.requireNonNull(owner, "owner must not be null");
        name = required("name", name, NAME_LENGTH);
        if (language == null) {
            throw new InvalidVariantException("language", "is required");
        }
        template = template == null ? Template.ATS : template;
        headline = optional("headline", headline, ProfileLimits.SHORT_TEXT_LENGTH);
        summary = optional("summary", summary, ProfileLimits.LONG_TEXT_LENGTH);
        hidden = Set.copyOf(ids("hidden", hidden == null ? List.of() : new ArrayList<>(hidden)));
        order = ids("order", order == null ? List.of() : order);
    }

    public boolean isOwnedBy(UserId user) {
        return owner.equals(user);
    }

    /** The CV this variant produces from {@code profile}. */
    public ResolvedCv apply(CareerProfile profile) {
        return VariantResolver.resolve(profile, this);
    }

    private static String required(String field, String value, int max) {
        String v = optional(field, value, max);
        if (v == null) {
            throw new InvalidVariantException(field, "is required");
        }
        return v;
    }

    private static String optional(String field, String value, int max) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String v = value.strip();
        if (v.length() > max) {
            throw new InvalidVariantException(field, "must be at most " + max + " characters");
        }
        return v;
    }

    /** Distinct ids in their original order, bounded; duplicates keep the first. */
    private static List<UUID> ids(String field, List<UUID> values) {
        if (values.size() > MAX_IDS) {
            throw new InvalidVariantException(field, "must contain at most " + MAX_IDS + " ids");
        }
        Set<UUID> result = new LinkedHashSet<>();
        for (int i = 0; i < values.size(); i++) {
            if (values.get(i) == null) {
                throw new InvalidVariantException(field + "[" + i + "]", "must not be null");
            }
            result.add(values.get(i));
        }
        return List.copyOf(result);
    }
}
