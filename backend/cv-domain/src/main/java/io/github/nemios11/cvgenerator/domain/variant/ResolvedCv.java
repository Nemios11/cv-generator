package io.github.nemios11.cvgenerator.domain.variant;

import io.github.nemios11.cvgenerator.domain.profile.LanguageSkill;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Language;
import java.time.YearMonth;
import java.util.List;

/**
 * The content of one CV, in one language, ready to render: texts are already
 * picked (with fallback to the other language) and hidden content is gone.
 * Optional texts are empty strings, never null.
 */
public record ResolvedCv(
        Language language,
        Header header,
        List<Job> experiences,
        List<Work> projects,
        List<Skills> skills,
        List<Study> education,
        List<Credential> certifications,
        List<Spoken> languages) {

    public record Header(
            String fullName,
            String headline,
            String location,
            String email,
            String phone,
            String website,
            String linkedin,
            String github,
            String summary) {}

    /** {@code end == null} means ongoing. */
    public record Job(
            String company,
            String role,
            String location,
            YearMonth start,
            YearMonth end,
            List<String> bullets,
            List<String> technologies) {}

    public record Work(String name, String description, List<String> highlights, List<String> technologies, String url) {}

    public record Skills(String name, List<String> items) {}

    public record Study(String qualification, String institution, String location, YearMonth start, YearMonth end) {}

    public record Credential(String name, String issuer, YearMonth issued, YearMonth expires, String url) {}

    public record Spoken(String language, LanguageSkill.Level level) {}
}
