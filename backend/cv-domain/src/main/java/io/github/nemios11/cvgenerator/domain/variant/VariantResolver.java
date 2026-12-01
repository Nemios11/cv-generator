package io.github.nemios11.cvgenerator.domain.variant;

import io.github.nemios11.cvgenerator.domain.profile.CareerProfile;
import io.github.nemios11.cvgenerator.domain.profile.LocalizedText;
import io.github.nemios11.cvgenerator.domain.profile.ProfileHeader;
import io.github.nemios11.cvgenerator.domain.profile.TextItem;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Language;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Credential;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Header;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Job;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Skills;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Spoken;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Study;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Work;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;

/** Applies a variant to a profile: language, own texts, hidden content and order. */
final class VariantResolver {

    private VariantResolver() {}

    static ResolvedCv resolve(CareerProfile profile, CvVariant variant) {
        Language lang = variant.language();
        Set<UUID> hidden = variant.hidden();
        Map<UUID, Integer> rank = new HashMap<>();
        for (int i = 0; i < variant.order().size(); i++) {
            rank.put(variant.order().get(i), i);
        }

        ProfileHeader h = profile.header();
        Header header = new Header(
                h.fullName(),
                variant.headline() != null ? variant.headline() : pick(h.headline(), lang),
                pick(h.location(), lang),
                orEmpty(h.email()),
                orEmpty(h.phone()),
                orEmpty(h.website()),
                orEmpty(h.linkedin()),
                orEmpty(h.github()),
                variant.summary() != null ? variant.summary() : pick(h.summary(), lang));

        return new ResolvedCv(
                lang,
                header,
                select(profile.experiences(), e -> e.id(), hidden, rank).stream()
                        .map(e -> new Job(e.company(), pick(e.role(), lang), pick(e.location(), lang),
                                e.period().start(), e.period().end(), items(e.bullets(), hidden, lang),
                                e.technologies()))
                        .toList(),
                select(profile.projects(), p -> p.id(), hidden, rank).stream()
                        .map(p -> new Work(pick(p.name(), lang), pick(p.description(), lang),
                                items(p.highlights(), hidden, lang), p.technologies(), orEmpty(p.url())))
                        .toList(),
                select(profile.skillGroups(), s -> s.id(), hidden, rank).stream()
                        .map(s -> new Skills(pick(s.name(), lang), items(s.items(), hidden, lang)))
                        // A group whose skills are all hidden would be an empty heading.
                        .filter(s -> !s.items().isEmpty())
                        .toList(),
                select(profile.education(), e -> e.id(), hidden, rank).stream()
                        .map(e -> new Study(pick(e.qualification(), lang), e.institution(), pick(e.location(), lang),
                                e.start(), e.end()))
                        .toList(),
                select(profile.certifications(), c -> c.id(), hidden, rank).stream()
                        .map(c -> new Credential(pick(c.name(), lang), c.issuer(), c.issued(), c.expires(),
                                orEmpty(c.credentialUrl())))
                        .toList(),
                select(profile.languages(), l -> l.id(), hidden, rank).stream()
                        .map(l -> new Spoken(pick(l.language(), lang), l.level()))
                        .toList());
    }

    /**
     * Visible entries; those listed in the variant order come first in that
     * order, the others follow in profile order (the sort is stable).
     */
    private static <T> List<T> select(List<T> entries, Function<T, UUID> id, Set<UUID> hidden,
            Map<UUID, Integer> rank) {
        return entries.stream()
                .filter(e -> !hidden.contains(id.apply(e)))
                .sorted(Comparator.comparingInt(e -> rank.getOrDefault(id.apply(e), Integer.MAX_VALUE)))
                .toList();
    }

    private static List<String> items(List<TextItem> items, Set<UUID> hidden, Language lang) {
        return items.stream()
                .filter(i -> !hidden.contains(i.id()))
                .map(i -> pick(i.text(), lang))
                .toList();
    }

    /** The text in {@code lang}, or in the other language when missing. */
    static String pick(LocalizedText text, Language lang) {
        String first = lang == Language.IT ? text.it() : text.en();
        return first.isEmpty() ? (lang == Language.IT ? text.en() : text.it()) : first;
    }

    private static String orEmpty(String value) {
        return value == null ? "" : value;
    }
}
