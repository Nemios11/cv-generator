package io.github.nemios11.cvgenerator.domain.variant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.nemios11.cvgenerator.domain.UserId;
import io.github.nemios11.cvgenerator.domain.profile.CareerProfile;
import io.github.nemios11.cvgenerator.domain.profile.Experience;
import io.github.nemios11.cvgenerator.domain.profile.LocalizedText;
import io.github.nemios11.cvgenerator.domain.profile.Period;
import io.github.nemios11.cvgenerator.domain.profile.ProfileHeader;
import io.github.nemios11.cvgenerator.domain.profile.SkillGroup;
import io.github.nemios11.cvgenerator.domain.profile.TextItem;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Language;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Template;
import java.time.YearMonth;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

class CvVariantTest {

    private static final UserId OWNER = new UserId("user-1");

    private static final UUID JOB_A = UUID.randomUUID();
    private static final UUID JOB_B = UUID.randomUUID();
    private static final UUID JOB_C = UUID.randomUUID();
    private static final UUID BULLET_1 = UUID.randomUUID();
    private static final UUID BULLET_2 = UUID.randomUUID();
    private static final UUID GROUP = UUID.randomUUID();
    private static final UUID SKILL = UUID.randomUUID();

    private static Experience job(UUID id, String company, List<TextItem> bullets) {
        return new Experience(id, company, LocalizedText.of("Sviluppatore", "Developer"), null,
                Period.ongoing(YearMonth.of(2020, 1)), bullets, List.of());
    }

    private static final CareerProfile PROFILE = new CareerProfile(OWNER,
            new ProfileHeader("Alex Example", LocalizedText.of("Sviluppatore", ""), null, "alex@example.com",
                    null, null, null, null, LocalizedText.of("Profilo", "Profile")),
            List.of(
                    job(JOB_A, "A", List.of(TextItem.of(BULLET_1, "uno", "one"), TextItem.of(BULLET_2, "due", ""))),
                    job(JOB_B, "B", List.of()),
                    job(JOB_C, "C", List.of())),
            List.of(),
            List.of(new SkillGroup(GROUP, LocalizedText.same("Cloud"), List.of(TextItem.of(SKILL, "AWS", "AWS")))),
            List.of(), List.of(), List.of());

    private static CvVariant variant(Language lang, Set<UUID> hidden, List<UUID> order) {
        return new CvVariant(UUID.randomUUID(), OWNER, "Backend", lang, Template.ATS, null, null, hidden, order);
    }

    @Nested
    class Resolution {

        @Test
        void everythingIsShownByDefault() {
            ResolvedCv cv = variant(Language.EN, Set.of(), List.of()).apply(PROFILE);
            assertThat(cv.experiences()).extracting(ResolvedCv.Job::company).containsExactly("A", "B", "C");
            assertThat(cv.experiences().getFirst().bullets()).containsExactly("one", "due");
            assertThat(cv.skills()).hasSize(1);
        }

        @Test
        void textsUseTheVariantLanguageWithFallback() {
            ResolvedCv en = variant(Language.EN, Set.of(), List.of()).apply(PROFILE);
            assertThat(en.header().headline()).isEqualTo("Sviluppatore"); // no English headline
            assertThat(en.header().summary()).isEqualTo("Profile");
            assertThat(en.experiences().getFirst().role()).isEqualTo("Developer");

            ResolvedCv it = variant(Language.IT, Set.of(), List.of()).apply(PROFILE);
            assertThat(it.experiences().getFirst().role()).isEqualTo("Sviluppatore");
            assertThat(it.experiences().getFirst().bullets()).containsExactly("uno", "due");
        }

        @Test
        void hiddenEntriesAndItemsAreLeftOut() {
            ResolvedCv cv = variant(Language.EN, Set.of(JOB_B, BULLET_1), List.of()).apply(PROFILE);
            assertThat(cv.experiences()).extracting(ResolvedCv.Job::company).containsExactly("A", "C");
            assertThat(cv.experiences().getFirst().bullets()).containsExactly("due");
        }

        @Test
        void aSkillGroupWithEveryItemHiddenDisappears() {
            ResolvedCv cv = variant(Language.EN, Set.of(SKILL), List.of()).apply(PROFILE);
            assertThat(cv.skills()).isEmpty();
        }

        @Test
        void orderedEntriesComeFirstAndTheRestKeepsProfileOrder() {
            ResolvedCv cv = variant(Language.EN, Set.of(), List.of(JOB_C)).apply(PROFILE);
            assertThat(cv.experiences()).extracting(ResolvedCv.Job::company).containsExactly("C", "A", "B");
        }

        @Test
        void unknownIdsAreIgnored() {
            UUID deleted = UUID.randomUUID();
            ResolvedCv cv = variant(Language.EN, Set.of(deleted), List.of(deleted, JOB_B)).apply(PROFILE);
            assertThat(cv.experiences()).extracting(ResolvedCv.Job::company).containsExactly("B", "A", "C");
        }

        @Test
        void ownHeadlineAndSummaryReplaceTheProfileOnes() {
            CvVariant own = new CvVariant(UUID.randomUUID(), OWNER, "Backend", Language.EN, Template.ATS,
                    " Java backend developer ", "Focused on APIs.", Set.of(), List.of());
            ResolvedCv cv = own.apply(PROFILE);
            assertThat(cv.header().headline()).isEqualTo("Java backend developer");
            assertThat(cv.header().summary()).isEqualTo("Focused on APIs.");
        }
    }

    @Nested
    class Invariants {

        @Test
        void nameAndLanguageAreRequired() {
            assertThatThrownBy(() -> new CvVariant(UUID.randomUUID(), OWNER, " ", Language.EN, null, null, null,
                    null, null))
                    .isInstanceOfSatisfying(InvalidVariantException.class, e -> assertThat(e.field()).isEqualTo("name"));
            assertThatThrownBy(() -> new CvVariant(UUID.randomUUID(), OWNER, "CV", null, null, null, null,
                    null, null))
                    .isInstanceOfSatisfying(InvalidVariantException.class,
                            e -> assertThat(e.field()).isEqualTo("language"));
        }

        @Test
        void defaultsAndNormalisation() {
            CvVariant v = new CvVariant(UUID.randomUUID(), OWNER, "CV", Language.IT, null, "  ", null, null,
                    List.of(JOB_B, JOB_A, JOB_B));
            assertThat(v.template()).isEqualTo(Template.ATS);
            assertThat(v.headline()).isNull();
            assertThat(v.hidden()).isEmpty();
            assertThat(v.order()).containsExactly(JOB_B, JOB_A);
        }

        @Test
        void nullIdsAreRejected() {
            assertThatThrownBy(() -> new CvVariant(UUID.randomUUID(), OWNER, "CV", Language.IT, null, null, null,
                    null, Arrays.asList(JOB_A, null)))
                    .isInstanceOfSatisfying(InvalidVariantException.class,
                            e -> assertThat(e.field()).isEqualTo("order[1]"));
        }
    }
}
